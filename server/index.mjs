// MediDay API server (plain node:http, no framework).
// Served by @aws-amplifygen3/adapter-nodejs under /api; static site from dist/.
//
// Access model: a household is identified only by its 6-character pairing
// code (like a family share code). The server connects to Postgres as
// amplify_admin via @aws-amplifygen3/db-js (RLS bypassed server-side), so
// every handler MUST check the code before touching a household's rows.
// No accounts, no cookies, no credentials in responses or logs.

import { createServer } from "node:http";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import pg from "pg";
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import * as webpush from "web-push";
import { recognizeLabel } from "./recognize.mjs";
import {
  DEFAULT_SETTINGS,
  isLowStock,
  isQuietMinutes,
  missedMessage,
  normalizeAlertSettings,
  normalizeLocale,
  normalizeSkipReason,
  planDoseReminders,
  planMissedAlerts,
  planRefillAlerts,
  pruneDedupeKeys,
  refillMessage,
  validateChanges,
  validateState,
} from "./alerts.mjs";

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY = 512 * 1024; // state sync cap
const MAX_IMAGE_BODY = 2.2 * 1024 * 1024; // base64 of a 1.5MB image + slack
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
const RECOGNIZE_DAILY_LIMIT = 30;

// ---------- database ----------
let poolPromise = null;
function pool() {
  poolPromise ??= (async () => {
    const db = createDatabaseConnector();
    const p = new pg.Pool({ ...(await db.pgConfig()), max: 5 });
    p.on("error", (err) => console.error("pg pool error:", err.message));
    return p;
  })();
  return poolPromise;
}
async function query(text, params) {
  const p = await pool();
  return p.query(text, params);
}

// ---------- helpers ----------
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
function newCode() {
  let s = "";
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}
const validCode = (c) => typeof c === "string" && /^[A-Z2-9]{6}$/.test(c.toUpperCase());
const normCode = (c) => String(c || "").trim().toUpperCase();

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  });
  res.end(body);
}
const fail = (res, status, error) => send(res, status, { error });

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("body too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readJson(req, limit = MAX_BODY) {
  const buf = await readBody(req, limit);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString("utf8"));
  } catch {
    throw Object.assign(new Error("invalid JSON"), { status: 400 });
  }
}

function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd) return fwd.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}
const ipHash = (req) =>
  createHash("sha256").update(`mediday:${clientIp(req)}`).digest("hex");

function stateView(row) {
  const state = row.state || {};
  const meds = Array.isArray(state.meds) ? state.meds : [];
  return {
    // stock/refillAt ride along verbatim (v3 contract); lowStock is computed
    // here for the family view and is not stored — clients must not send it
    // back as authoritative (it is ignored on write, recomputed on read).
    meds: meds.map((m) => ({ ...m, lowStock: isLowStock(m) })),
    events: Array.isArray(state.events) ? state.events : [],
    changes: Array.isArray(state.changes) ? state.changes : [],
    person: typeof state.person === "string" ? state.person : "",
    settings: normalizeAlertSettings(state.settings),
    version: row.version,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

// ---------- handlers ----------
async function createHousehold(req, res) {
  await readJson(req).catch(() => ({})); // body optional; drain it
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newCode();
    try {
      await query(
        "insert into public.households (code, state) values ($1, $2::jsonb)",
        [code, JSON.stringify({ meds: [], events: [], person: "", settings: DEFAULT_SETTINGS })],
      );
      return send(res, 201, { code });
    } catch (err) {
      if (err.code === "23505") continue; // code collision, retry
      throw err;
    }
  }
  return fail(res, 500, "could not create household");
}

async function getState(req, res, url) {
  const code = normCode(url.searchParams.get("code"));
  if (!validCode(code)) return fail(res, 400, "invalid code");
  const { rows } = await query(
    "select state, version, updated_at from public.households where code = $1",
    [code],
  );
  if (!rows.length) return fail(res, 404, "unknown code");
  return send(res, 200, stateView(rows[0]));
}

// validateState lives in alerts.mjs (pure, unit-tested). It also checks the
// v3 stock/refillAt fields; unknown med fields pass through untouched so
// older/newer clients can sync without losing data.
async function putState(req, res) {
  const body = await readJson(req);
  const code = normCode(body.code);
  if (!validCode(code)) return fail(res, 400, "invalid code");
  const problem = validateState(body.meds, body.events) || validateChanges(body.changes);
  if (problem) return fail(res, 400, problem);

  // Settings: store the normalized copy when the client sends them; when an
  // older client omits them, preserve what is already stored instead of
  // wiping the family's alert preferences on every sync.
  let settings, storedChanges;
  if (body.settings !== undefined && body.changes !== undefined) {
    settings = normalizeAlertSettings(body.settings);
  } else {
    const { rows } = await query(
      "select state->'settings' as settings, state->'changes' as changes from public.households where code = $1",
      [code],
    );
    if (!rows.length) return fail(res, 404, "unknown code");
    settings = body.settings !== undefined
      ? normalizeAlertSettings(body.settings)
      : normalizeAlertSettings(rows[0].settings);
    storedChanges = Array.isArray(rows[0].changes) ? rows[0].changes : [];
  }

  const state = {
    // lowStock is a read-time computation; never persist a client's copy.
    meds: body.meds.map(({ lowStock, ...m }) => m),
    events: body.events,
    changes: body.changes !== undefined ? body.changes : (storedChanges || []),
    person: typeof body.person === "string" ? body.person.slice(0, 80) : "",
    settings,
  };
  const { rows } = await query(
    `update public.households
        set state = $2::jsonb, version = version + 1, updated_at = now()
      where code = $1
      returning version, updated_at`,
    [code, JSON.stringify(state)],
  );
  if (!rows.length) return fail(res, 404, "unknown code");
  return send(res, 200, {
    version: rows[0].version,
    updatedAt: new Date(rows[0].updated_at).toISOString(),
    settings,
  });
}

// Alert settings only (grace period, quiet hours, locale, on/off), so the
// UI can change them without pushing the whole state. Same trust model as
// checkoff: knowing the pairing code is the capability.
async function putSettings(req, res) {
  const body = await readJson(req);
  const code = normCode(body.code);
  if (!validCode(code)) return fail(res, 400, "invalid code");
  if (!body.settings || typeof body.settings !== "object")
    return fail(res, 400, "settings object required");
  const settings = normalizeAlertSettings(body.settings);
  const { rows } = await query(
    `update public.households
        set state = jsonb_set(coalesce(state, '{}'::jsonb), '{settings}', $2::jsonb),
            version = version + 1, updated_at = now()
      where code = $1
      returning version, updated_at`,
    [code, JSON.stringify(settings)],
  );
  if (!rows.length) return fail(res, 404, "unknown code");
  return send(res, 200, {
    version: rows[0].version,
    updatedAt: new Date(rows[0].updated_at).toISOString(),
    settings,
  });
}

async function checkoff(req, res) {
  const body = await readJson(req);
  const code = normCode(body.code);
  if (!validCode(code)) return fail(res, 400, "invalid code");
  const { medId, date, time } = body;
  if (typeof medId !== "string" || !medId || medId.length > 64)
    return fail(res, 400, "medId required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return fail(res, 400, "date must be YYYY-MM-DD");
  if (!/^\d{2}:\d{2}$/.test(time || "")) return fail(res, 400, "time must be HH:MM");
  const taken = body.taken !== false;
  // Skip-this-dose: taken=false + skipped=true + a known reason code.
  // Anything else claiming to be a skip is rejected, not stored.
  const skipped = !taken && body.skipped === true;
  const skipReason = skipped ? normalizeSkipReason(body.skipReason) : null;
  if (skipped && !skipReason) return fail(res, 400, "skipReason must be a known reason code");
  // Snooze: taken=false + snoozedUntil "HH:MM" (null clears it). The
  // alert planner re-caps it at dose+60min, so it cannot bury a dose.
  const snoozedUntil = !taken && !skipped && typeof body.snoozedUntil === "string" ? body.snoozedUntil : null;
  if (snoozedUntil !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(snoozedUntil))
    return fail(res, 400, "snoozedUntil must be an HH:MM time");

  const client = await (await pool()).connect();
  try {
    await client.query("begin");
    const { rows } = await client.query(
      "select state, version from public.households where code = $1 for update",
      [code],
    );
    if (!rows.length) {
      await client.query("rollback");
      return fail(res, 404, "unknown code");
    }
    const state = rows[0].state || {};
    const events = Array.isArray(state.events) ? state.events : [];
    const key = (e) => e && e.medId === medId && e.date === date && e.time === time;
    const idx = events.findIndex(key);
    const event = { medId, date, time, taken, at: new Date().toISOString() };
    if (taken && typeof body.takenAt === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.takenAt))
      event.takenAt = body.takenAt;
    if (skipped) { event.skipped = true; event.skipReason = skipReason; }
    if (snoozedUntil) event.snoozedUntil = snoozedUntil;
    if (idx >= 0) events[idx] = event;
    else events.push(event);
    // Keep the log bounded: drop oldest beyond 2000.
    state.events = events.slice(-2000);
    const upd = await client.query(
      `update public.households
          set state = $2::jsonb, version = version + 1, updated_at = now()
        where code = $1 returning version`,
      [code, JSON.stringify(state)],
    );
    await client.query("commit");
    return send(res, 200, { version: upd.rows[0].version });
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function recognize(req, res) {
  const body = await readJson(req, MAX_IMAGE_BODY);
  const b64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
  const raw = b64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "");
  if (!raw) return fail(res, 400, "imageBase64 required");
  let bytes;
  try {
    bytes = Buffer.from(raw, "base64");
  } catch {
    return fail(res, 400, "imageBase64 is not valid base64");
  }
  if (!bytes.length) return fail(res, 400, "empty image");
  if (bytes.length > MAX_IMAGE_BYTES) return fail(res, 413, "image too large (max 1.5MB)");

  // Rate limit: 30/day/IP, counted in recognize_log (hashed IP, no image stored).
  const hash = ipHash(req);
  const { rows } = await query(
    `insert into public.recognize_log (ip_hash, day, count) values ($1, current_date, 1)
     on conflict (ip_hash, day) do update set count = public.recognize_log.count + 1
     returning count`,
    [hash],
  );
  if (rows[0].count > RECOGNIZE_DAILY_LIMIT)
    return fail(res, 429, "daily recognition limit reached");

  try {
    const result = await recognizeLabel(bytes);
    return send(res, 200, result);
  } catch (err) {
    console.error("recognize failed:", err.name || "error");
    return fail(res, 502, "recognition service unavailable");
  }
}

// ---------- web push ----------
function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY || "";
  const subject = process.env.VAPID_SUBJECT || "mailto:mediday@example.com";
  return { publicKey, privateKey, subject };
}

async function pushSubscribe(req, res) {
  const body = await readJson(req);
  const code = normCode(body.code);
  if (!validCode(code)) return fail(res, 400, "invalid code");
  const sub = body.subscription;
  if (!sub || typeof sub.endpoint !== "string" || !sub.endpoint.startsWith("https://"))
    return fail(res, 400, "subscription.endpoint required");
  const tz = typeof body.timezone === "string" && body.timezone ? body.timezone.slice(0, 64) : "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    return fail(res, 400, "invalid timezone");
  }
  const { rows } = await query("select 1 from public.households where code = $1", [code]);
  if (!rows.length) return fail(res, 404, "unknown code");
  // v3: role "family" subscribers get missed-dose/refill alerts instead of
  // dose-time reminders; locale picks their alert language. Both optional —
  // older clients keep the patient/en-default behaviour.
  const role = body.role === "family" ? "family" : "patient";
  const locale = normalizeLocale(body.locale);
  try {
    await query(
      `insert into public.push_subs (code, endpoint, sub, tz, role, locale)
       values ($1, $2, $3::jsonb, $4, $5, $6)
       on conflict (endpoint) do update
         set code = excluded.code, sub = excluded.sub, tz = excluded.tz,
             role = excluded.role, locale = excluded.locale`,
      [code, sub.endpoint, JSON.stringify(sub), tz, role, locale],
    );
  } catch (err) {
    // Rollout safety: if this code deploys before the v3 migration, the
    // role/locale columns do not exist yet (42703). Fall back to the v2
    // insert so reminders keep working; family alerts start once the
    // migration lands and the family member re-subscribes.
    if (err.code !== "42703") throw err;
    await query(
      `insert into public.push_subs (code, endpoint, sub, tz)
       values ($1, $2, $3::jsonb, $4)
       on conflict (endpoint) do update
         set code = excluded.code, sub = excluded.sub, tz = excluded.tz`,
      [code, sub.endpoint, JSON.stringify(sub), tz],
    );
  }
  return send(res, 200, { ok: true, role, locale });
}

async function pushUnsubscribe(req, res) {
  const body = await readJson(req);
  const code = normCode(body.code);
  if (!validCode(code)) return fail(res, 400, "invalid code");
  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  if (!endpoint.startsWith("https://")) return fail(res, 400, "endpoint required");
  await query("delete from public.push_subs where code = $1 and endpoint = $2", [code, endpoint]);
  return send(res, 200, { ok: true });
}

// Local wall-clock parts for a timezone, e.g. { date: "2026-12-13", minutes: 480 }
function localParts(tz, when = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(when);
  const get = (t) => parts.find((p) => p.type === t)?.value || "00";
  const hour = Number(get("hour")) % 24;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: hour * 60 + Number(get("minute")),
  };
}

// Per-minute dispatch (EventBridge Scheduler -> Lambda -> here; see
// infra/README.md). Patient subscribers get dose-time reminders; family
// subscribers get missed-dose/escalation and refill alerts instead.
// All decision logic is pure and unit-tested in alerts.mjs; this handler
// only does I/O. Dedupe keys live in push_subs.last_sent per subscriber,
// so every family member gets exactly one alert per dose instance.
// Cost guard: one bounded scan, at most two bundled pushes per family
// subscriber per tick (one missed-dose, one refill), Web Push is free.
async function cronDispatch(req, res) {
  await readBody(req, 64 * 1024).catch(() => Buffer.alloc(0)); // drain
  const secret = process.env.CRON_SECRET || "";
  const given = req.headers["x-cron-secret"] || "";
  const ok =
    secret.length > 0 &&
    given.length === secret.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return fail(res, 401, "unauthorized");

  const { publicKey, privateKey, subject } = vapid();
  if (!publicKey || !privateKey) return fail(res, 503, "push not configured");
  webpush.setVapidDetails(subject, publicKey, privateKey);

  let subs;
  try {
    ({ rows: subs } = await query(
      `select p.id, p.code, p.endpoint, p.sub, p.tz, p.last_sent,
              p.role, p.locale, h.state, h.created_at
         from public.push_subs p
         join public.households h on h.code = p.code
        limit 5000`,
    ));
  } catch (err) {
    // Pre-migration rollout: role/locale columns missing (42703). Treat
    // everyone as a patient subscriber so dose reminders keep flowing.
    if (err.code !== "42703") throw err;
    ({ rows: subs } = await query(
      `select p.id, p.code, p.endpoint, p.sub, p.tz, p.last_sent,
              'patient' as role, null as locale, h.state, h.created_at
         from public.push_subs p
         join public.households h on h.code = p.code
        limit 5000`,
    ));
  }

  let sent = 0; // patient dose-time reminders
  let missed = 0; // family missed-dose pushes (bundled)
  let escalations = 0; // family pushes containing an escalation
  let refill = 0; // family refill pushes (bundled)
  let pruned = 0;
  const now = new Date();

  const saveLastSent = (id, lastSent) =>
    query("update public.push_subs set last_sent = $2::jsonb where id = $1",
      [id, JSON.stringify(lastSent)]);

  for (const row of subs) {
    let local;
    let yesterday;
    try {
      local = localParts(row.tz, now);
      yesterday = localParts(row.tz, new Date(now.getTime() - 24 * 3600 * 1000)).date;
    } catch {
      continue;
    }
    const meds = Array.isArray(row.state?.meds) ? row.state.meds : [];
    const events = Array.isArray(row.state?.events) ? row.state.events : [];
    const person = typeof row.state?.person === "string" ? row.state.person : "";
    const settings = normalizeAlertSettings(row.state?.settings);
    // Prune dedupe keys older than yesterday (yesterday's keys must survive
    // so a quiet-suppressed evening escalation dedupes this morning).
    const lastSent = pruneDedupeKeys(
      row.last_sent && typeof row.last_sent === "object" ? row.last_sent : {},
      yesterday,
    );
    const alertedKeys = new Set(Object.keys(lastSent));

    // Sends one push; returns "sent" | "pruned" | "failed".
    const push = async (payloadObj, urgency = "high") => {
      try {
        await webpush.sendNotification(row.sub, JSON.stringify(payloadObj),
          { TTL: 3600, urgency });
        return "sent";
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await query("delete from public.push_subs where id = $1", [row.id]);
          pruned++;
          return "pruned";
        }
        console.error("push send failed:", err.statusCode || err.message);
        return "failed";
      }
    };

    if (row.role === "family") {
      const locale = normalizeLocale(row.locale) || settings.locale || "en";
      const familyUrl = `/?family=${row.code}`;
      let dirty = JSON.stringify(lastSent) !== JSON.stringify(row.last_sent);

      // --- missed doses / escalation ---
      let notBefore = null;
      try {
        notBefore = localParts(row.tz, new Date(row.created_at));
      } catch { /* created_at always parses; guard anyway */ }
      const doseAlerts = planMissedAlerts({
        meds, events,
        today: local.date, yesterday,
        nowMinutes: local.minutes,
        settings, alertedKeys, notBefore,
      });
      if (doseAlerts.length) {
        const msg = missedMessage({ person, alerts: doseAlerts, locale });
        const result = await push({
          ...msg,
          url: familyUrl,
          tag: `mediday-missed-${doseAlerts[0].date}-${doseAlerts[0].time}`,
        });
        if (result === "sent") {
          missed++;
          if (doseAlerts.some((a) => a.stage === "escalation")) escalations++;
          // Mark dedupe keys only after a successful send, so a transient
          // push failure retries next minute instead of losing the alert.
          for (const a of doseAlerts)
            for (const k of a.markKeys) lastSent[k] = now.toISOString();
          dirty = true;
        } else if (result === "pruned") {
          continue;
        }
      }

      // --- refill / low stock ---
      const plan = planRefillAlerts(meds, alertedKeys, settings);
      // Re-arm: drop refill keys for medicines back above threshold (or
      // removed/untracked) even when nothing is sent this tick.
      for (const k of Object.keys(lastSent)) {
        if (k.startsWith("refill|") && !plan.keepKeys.has(k)) {
          delete lastSent[k];
          dirty = true;
        }
      }
      // Refill is non-urgent: quiet hours delay it to the morning. The
      // dedupe key is only marked on send, so it re-plans next tick.
      if (plan.alerts.length && !isQuietMinutes(local.minutes, settings)) {
        const msg = refillMessage({ person, alerts: plan.alerts, locale });
        const result = await push(
          { ...msg, url: familyUrl, tag: "mediday-refill" },
          "normal",
        );
        if (result === "sent") {
          refill++;
          for (const a of plan.alerts) lastSent[a.key] = now.toISOString();
          dirty = true;
        } else if (result === "pruned") {
          continue;
        }
      }

      if (dirty) await saveLastSent(row.id, lastSent);
      continue;
    }

    // --- patient dose-time reminder (pure planner in alerts.mjs;
    // taken, skipped and paused doses never remind) ---
    const due = planDoseReminders({
      meds, events, date: local.date, nowMinutes: local.minutes, lastSent,
    });
    if (!due.length) {
      if (JSON.stringify(lastSent) !== JSON.stringify(row.last_sent))
        await saveLastSent(row.id, lastSent);
      continue;
    }

    const names = due.map((d) => d.med.name).join(", ");
    const result = await push({
      title: "Time for your medicine 💊",
      body: due.length === 1
        ? `${due[0].med.name}${due[0].med.dose ? ` — ${due[0].med.dose}` : ""}`
        : `${names}`,
      url: "/",
    });
    if (result === "sent") {
      sent++;
      for (const d of due) lastSent[d.key] = now.toISOString();
      await saveLastSent(row.id, lastSent);
    }
  }
  return send(res, 200, { sent, missed, escalations, refill, pruned });
}

async function health(req, res) {
  let db = false;
  try {
    await query("select 1");
    db = true;
  } catch (err) {
    console.error("health db check failed:", err.message);
  }
  return send(res, 200, { ok: true, db });
}

// ---------- router ----------
const routes = new Map([
  ["POST /api/household", createHousehold],
  ["GET /api/state", getState],
  ["PUT /api/state", putState],
  ["PUT /api/settings", putSettings],
  ["POST /api/checkoff", checkoff],
  ["POST /api/recognize", recognize],
  ["GET /api/push/vapid", (req, res) => send(res, 200, { publicKey: vapid().publicKey })],
  ["POST /api/push/subscribe", pushSubscribe],
  ["POST /api/push/unsubscribe", pushUnsubscribe],
  ["POST /api/cron/dispatch", cronDispatch],
  ["GET /api/health", health],
]);

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    // Same-origin only: no CORS headers are ever emitted. Reject cross-site
    // browser calls that carry an Origin from another host.
    const origin = req.headers.origin;
    if (origin) {
      try {
        if (new URL(origin).host !== req.headers.host)
          return fail(res, 403, "cross-origin not allowed");
      } catch {
        return fail(res, 403, "cross-origin not allowed");
      }
    }
    const handler = routes.get(`${req.method} ${url.pathname}`);
    if (!handler) return fail(res, 404, "not found");
    await handler(req, res, url);
  } catch (err) {
    if (err.status) return fail(res, err.status, err.message);
    console.error("request failed:", err.message);
    if (!res.headersSent) fail(res, 500, "internal error");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`mediday api listening on ${HOST}:${PORT}`);
});
