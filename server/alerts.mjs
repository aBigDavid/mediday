// MediDay v3 pure alert logic: missed-dose family alerts, quiet hours,
// refill (low-stock) alerts, alert settings, and state validation.
//
// This module has NO database, network, or AWS imports on purpose: every
// function is deterministic given its inputs, so test-backend.mjs can cover
// the behaviour locally without AWS. server/index.mjs owns all I/O (Postgres,
// Web Push) and calls into here from the per-minute cron dispatch.
//
// Data contract (shared with the frontend):
//   med.stock    pills remaining; null/undefined = untracked
//   med.refillAt low-stock threshold; default 7 when absent
//   med.addedAt  optional ISO timestamp; dose instances before it never alert
//   state.settings  alert settings object (see normalizeAlertSettings)

export const DEFAULT_SETTINGS = Object.freeze({
  missedAlerts: true, // family push when a dose is still untaken after grace
  refillAlerts: true, // family push when stock crosses the refill threshold
  graceMinutes: 60, // wait this long after dose time before alerting family
  escalationMinutes: 120, // second alert this long after the first; 0 = off
  quietHours: true, // suppress family alerts during the quiet window
  quietStart: "22:00",
  quietEnd: "07:00",
  locale: null, // "zh" | "en" | null (fall back to subscriber locale, then en)
});

// A dose older than this never alerts: the weekly report covers ancient
// misses, and a family member who subscribes late must not get stale spam.
export const MAX_OVERDUE_MINUTES = 16 * 60;

const TIME_RE = /^(\d{2}):(\d{2})$/;

export function minutesOf(time) {
  const m = TIME_RE.exec(typeof time === "string" ? time : "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

const clampInt = (v, lo, hi, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
};

export function normalizeLocale(v) {
  if (typeof v !== "string" || !v) return null;
  const s = v.toLowerCase();
  if (s.startsWith("zh")) return "zh";
  if (s.startsWith("en")) return "en";
  return null;
}

// Validate/clamp whatever the client sent into a complete settings object.
// Never throws: bad fields fall back to defaults, so a buggy client cannot
// wedge the cron dispatch.
export function normalizeAlertSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const bool = (v, dflt) => (typeof v === "boolean" ? v : dflt);
  const time = (v, dflt) => (minutesOf(v) === null ? dflt : v);
  return {
    missedAlerts: bool(s.missedAlerts, DEFAULT_SETTINGS.missedAlerts),
    refillAlerts: bool(s.refillAlerts, DEFAULT_SETTINGS.refillAlerts),
    graceMinutes: clampInt(s.graceMinutes, 5, 720, DEFAULT_SETTINGS.graceMinutes),
    escalationMinutes:
      s.escalationMinutes === 0
        ? 0
        : clampInt(s.escalationMinutes, 15, 1440, DEFAULT_SETTINGS.escalationMinutes),
    quietHours: bool(s.quietHours, DEFAULT_SETTINGS.quietHours),
    quietStart: time(s.quietStart, DEFAULT_SETTINGS.quietStart),
    quietEnd: time(s.quietEnd, DEFAULT_SETTINGS.quietEnd),
    locale: normalizeLocale(s.locale),
  };
}

// Is `minutes` (local wall-clock, 0..1439) inside the quiet window?
// Handles windows that wrap past midnight (22:00-07:00). Start is inclusive,
// end is exclusive, so 07:00 itself is allowed to alert. Equal start/end
// means "no quiet window".
export function isQuietMinutes(minutes, settings) {
  if (!settings.quietHours) return false;
  const start = minutesOf(settings.quietStart);
  const end = minutesOf(settings.quietEnd);
  if (start === null || end === null || start === end) return false;
  if (start < end) return minutes >= start && minutes < end;
  return minutes >= start || minutes < end; // wraps midnight
}

// ---------- stock / refill ----------

export function refillThreshold(med) {
  const n = Number(med?.refillAt);
  return Number.isFinite(n) && med.refillAt !== null && med.refillAt !== undefined
    ? Math.min(1000, Math.max(0, Math.round(n)))
    : 7;
}

export function trackedStock(med) {
  if (!med || med.stock === null || med.stock === undefined) return null;
  const n = Number(med.stock);
  return Number.isFinite(n) ? n : null;
}

export function isLowStock(med) {
  const stock = trackedStock(med);
  return stock !== null && stock <= refillThreshold(med);
}

// Plan refill alerts for one household.
//   alertedKeys: Set of dedupe keys already persisted for this subscriber
// Returns { alerts, keepKeys }:
//   alerts   [{ key, med, stock, threshold }] to send now (one per crossing)
//   keepKeys refill dedupe keys that must stay persisted. A key is dropped
//            (re-armed) once the medicine is back above its threshold,
//            untracked, or removed — so the next crossing alerts again.
//            Keys for medicines still low are kept, so 7 -> 6 -> 5 pills
//            produces exactly one alert, not three.
export function planRefillAlerts(meds, alertedKeys, settings) {
  const alerts = [];
  const keepKeys = new Set();
  for (const med of Array.isArray(meds) ? meds : []) {
    if (!med || typeof med.id !== "string" || !med.id) continue;
    const key = `refill|${med.id}`;
    if (!isLowStock(med)) continue; // above threshold / untracked: re-arm
    keepKeys.add(key);
    if (settings.refillAlerts && !alertedKeys.has(key)) {
      alerts.push({ key, med, stock: trackedStock(med), threshold: refillThreshold(med) });
    }
  }
  return { alerts, keepKeys };
}

// ---------- missed doses ----------

// Plan missed-dose / escalation alerts for one family subscriber.
//   meds, events   household state (events: [{medId, date, time, taken}])
//   today          subscriber-local date "YYYY-MM-DD"
//   yesterday      subscriber-local previous date (evening doses whose alert
//                  was quiet-suppressed catch up the next morning)
//   nowMinutes     subscriber-local wall-clock minutes
//   alertedKeys    Set of persisted dedupe keys for this subscriber
//   notBefore      optional { date, minutes }: dose instances at/before this
//                  moment never alert (household creation time)
// Returns [{ key, markKeys, stage, med, date, time, overdueMinutes }]
//   stage "missed"     first alert, graceMinutes after the dose time
//   stage "escalation" second alert, escalationMinutes after the first;
//                      if both stages come due in the same tick (quiet
//                      hours, downtime), only the escalation is returned
//                      and markKeys includes the missed key so the family
//                      gets one ping, not two.
export function planMissedAlerts({
  meds,
  events,
  today,
  yesterday,
  nowMinutes,
  settings,
  alertedKeys,
  notBefore = null,
}) {
  if (!settings.missedAlerts) return [];
  if (isQuietMinutes(nowMinutes, settings)) return [];

  const taken = new Set(
    (Array.isArray(events) ? events : [])
      .filter((e) => e?.taken)
      .map((e) => `${e.date}|${e.medId}|${e.time}`),
  );

  const out = [];
  const days = [
    { date: today, dayOffset: 0 },
    ...(yesterday && yesterday !== today ? [{ date: yesterday, dayOffset: 1440 }] : []),
  ];

  for (const med of Array.isArray(meds) ? meds : []) {
    if (!med || typeof med.id !== "string" || !med.id) continue;
    // Optional frontend field: never alert for doses before the med existed.
    const addedAt = typeof med.addedAt === "string" ? med.addedAt : null;
    for (const time of Array.isArray(med.times) ? med.times : []) {
      const dueMin = minutesOf(time);
      if (dueMin === null) continue;
      for (const { date, dayOffset } of days) {
        const overdue = nowMinutes + dayOffset - dueMin;
        if (overdue < settings.graceMinutes) continue;
        if (overdue > MAX_OVERDUE_MINUTES) continue; // stale; report covers it
        if (taken.has(`${date}|${med.id}|${time}`)) continue;
        if (
          notBefore &&
          (date < notBefore.date ||
            (date === notBefore.date && dueMin <= notBefore.minutes))
        ) {
          continue;
        }
        if (addedAt) {
          // addedAt is an ISO instant; compare at date granularity plus a
          // same-day check is impossible without the subscriber timezone,
          // so only skip whole days before the med was added. The server
          // passes household creation as notBefore for the precise guard.
          if (date < addedAt.slice(0, 10)) continue;
        }

        const missedKey = `missed|${date}|${med.id}|${time}`;
        const escKey = `esc|${date}|${med.id}|${time}`;
        const escDue =
          settings.escalationMinutes > 0 &&
          overdue >= settings.graceMinutes + settings.escalationMinutes;

        if (escDue && !alertedKeys.has(escKey)) {
          out.push({
            key: escKey,
            markKeys: [escKey, missedKey],
            stage: "escalation",
            med,
            date,
            time,
            overdueMinutes: overdue,
          });
        } else if (!escDue && !alertedKeys.has(missedKey)) {
          out.push({
            key: missedKey,
            markKeys: [missedKey],
            stage: "missed",
            med,
            date,
            time,
            overdueMinutes: overdue,
          });
        }
        // If escDue but escalation already sent, nothing more for this dose.
        // If missed sent and escalation not yet due, wait for escalation.
      }
    }
  }
  // Oldest dose first, so a bundled message reads chronologically.
  out.sort((a, b) => b.overdueMinutes - a.overdueMinutes);
  return out;
}

// ---------- dedupe-key housekeeping ----------

// Date embedded in a dedupe key, or null for dateless keys (refill|...).
// Key formats: "YYYY-MM-DD|medId|time" (dose reminder),
// "missed|YYYY-MM-DD|medId|time", "esc|YYYY-MM-DD|medId|time".
export function dedupeKeyDate(key) {
  const m = /(?:^|\|)(\d{4}-\d{2}-\d{2})\|/.exec(key);
  return m ? m[1] : null;
}

// Drop dedupe keys whose dose date is before `keepFromDate` (pass yesterday,
// so last night's escalation dedupe survives into this morning). Dateless
// keys (refill) are kept here; planRefillAlerts re-arms those separately.
export function pruneDedupeKeys(lastSent, keepFromDate) {
  const out = {};
  for (const [k, v] of Object.entries(lastSent || {})) {
    const d = dedupeKeyDate(k);
    if (d && d < keepFromDate) continue;
    out[k] = v;
  }
  return out;
}

// ---------- push message text ----------

export function missedMessage({ person, alerts, locale }) {
  const zh = locale === "zh";
  const who = typeof person === "string" && person.trim() ? person.trim() : null;
  const escalated = alerts.some((a) => a.stage === "escalation");
  if (alerts.length === 1) {
    const a = alerts[0];
    return zh
      ? {
          title: escalated ? "仍未服药提醒" : "漏服提醒",
          body: `${who ? `${who} ` : ""}${a.time} 的${a.med.name}还没吃`,
        }
      : {
          title: escalated ? "Still not taken" : "Missed dose",
          body: `${who || "Your loved one"} hasn't taken the ${a.time} ${a.med.name} yet.`,
        };
  }
  const list = alerts.map((a) => `${a.time} ${a.med.name}`).join(zh ? "、" : ", ");
  return zh
    ? {
        title: escalated ? "仍未服药提醒" : "漏服提醒",
        body: `${who ? `${who} ` : ""}有 ${alerts.length} 次药还没吃：${list}`,
      }
    : {
        title: escalated ? "Still not taken" : "Missed doses",
        body: `${who || "Your loved one"} hasn't taken ${alerts.length} doses yet: ${list}.`,
      };
}

export function refillMessage({ person, alerts, locale }) {
  const zh = locale === "zh";
  const who = typeof person === "string" && person.trim() ? person.trim() : null;
  if (alerts.length === 1) {
    const a = alerts[0];
    return zh
      ? {
          title: "该补药了",
          body: `${who ? `${who}的` : ""}${a.med.name}快吃完了，只剩 ${a.stock} 片`,
        }
      : {
          title: "Time to refill",
          body: `${who ? `${who}'s ` : ""}${a.med.name} is running low — ${a.stock} left.`,
        };
  }
  const list = alerts.map((a) => `${a.med.name} (${a.stock})`).join(zh ? "、" : ", ");
  return zh
    ? { title: "该补药了", body: `这些药快吃完了：${list}` }
    : { title: "Time to refill", body: `Running low: ${list}.` };
}

// ---------- state validation (shared by PUT /api/state) ----------

export function validateState(meds, events) {
  if (!Array.isArray(meds) || meds.length > 50) return "meds must be an array of at most 50";
  if (!Array.isArray(events) || events.length > 2000)
    return "events must be an array of at most 2000";
  for (const m of meds) {
    if (!m || typeof m !== "object" || typeof m.name !== "string" || m.name.length > 120)
      return "each med needs a name";
    if (m.times !== undefined && (!Array.isArray(m.times) || m.times.length > 8))
      return "med.times must be an array of at most 8";
    // v3 stock contract: null/absent = untracked; otherwise a sane count.
    if (m.stock !== undefined && m.stock !== null) {
      if (typeof m.stock !== "number" || !Number.isFinite(m.stock) || m.stock < 0 || m.stock > 100000)
        return "med.stock must be null or a number between 0 and 100000";
    }
    if (m.refillAt !== undefined && m.refillAt !== null) {
      if (
        typeof m.refillAt !== "number" ||
        !Number.isFinite(m.refillAt) ||
        m.refillAt < 0 ||
        m.refillAt > 1000
      )
        return "med.refillAt must be null or a number between 0 and 1000";
    }
    // expiry contract: absent/null, or a real YYYY-MM-DD date.
    if (m.expires !== undefined && m.expires !== null) {
      const mm = typeof m.expires === "string" && m.expires.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const d = mm && new Date(Date.UTC(+mm[1], +mm[2] - 1, +mm[3]));
      if (!mm || d.getUTCFullYear() !== +mm[1] || d.getUTCMonth() !== +mm[2] - 1 || d.getUTCDate() !== +mm[3])
        return "med.expires must be null or a YYYY-MM-DD date";
    }
  }
  // taken-at contract: absent/null, or a real HH:MM clock time.
  for (const e of events) {
    if (e && e.takenAt !== undefined && e.takenAt !== null) {
      const mm = typeof e.takenAt === "string" && e.takenAt.match(/^(\d{2}):(\d{2})$/);
      if (!mm || +mm[1] > 23 || +mm[2] > 59)
        return "event.takenAt must be null or an HH:MM time";
    }
  }
  return null;
}
