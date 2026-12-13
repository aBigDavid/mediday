/* MediDay self-check: share-link round-trip (incl. non-ASCII), dose grouping,
   and an HTTP smoke test of the built site. Run: npm test */
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import assert from "node:assert";

const src = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const grab = (name) => {
  const m = src.match(new RegExp(`function ${name}[\\s\\S]*?\\n}`));
  assert(m, `function ${name} not found`);
  return m[0];
};
const todayKey = new Function(`${src.match(/const todayKey[\s\S]*?;\n/)[0]}; return todayKey;`)();
const pickToday = new Function("todayKey", `${grab("pickToday")}; return pickToday;`)(todayKey);
const encodeShare = new Function("pickToday", `${grab("encodeShare")}; return encodeShare;`)(pickToday);
const decodeShare = new Function(`${grab("decodeShare")}; return decodeShare;`)();
const groupOf = new Function(`${grab("groupOf")}; return groupOf;`)();

// 1. Share round-trip, including Chinese names/notes (UTF-8 safety)
const state = {
  person: "王奶奶",
  meds: [{ id: "a1", name: "氨氯地平", dose: "1片 · 5mg", note: "饭后吃", color: "#1d4ed8", times: ["08:00", "21:30"], stock: 5, refillAt: 7 }],
  taken: { [`${todayKey()}|a1|08:00`]: true, "2020-01-01|a1|08:00": true },
};
const code = encodeShare(state);
assert(/^[A-Za-z0-9_-]+$/.test(code), "share code must be URL-safe");
const back = decodeShare(code);
assert.equal(back.person, "王奶奶");
assert.equal(back.meds[0].name, "氨氯地平");
assert.deepEqual(back.meds[0].times, ["08:00", "21:30"]);
assert.equal(back.meds[0].stock, 5, "stock travels in the share link");
assert.equal(back.meds[0].refillAt, 7);
assert.equal(Object.keys(back.taken).length, 1, "only today's ticks travel in the link");
assert.throws(() => decodeShare("!!!not-base64!!!"), undefined, "garbage link rejected");
console.log("✓ share link round-trip (UTF-8, URL-safe, today-only ticks)");

// 2. Time-of-day grouping
assert.equal(groupOf("08:00"), "Morning");
assert.equal(groupOf("12:30"), "Midday");
assert.equal(groupOf("18:00"), "Evening");
assert.equal(groupOf("21:30"), "Bedtime");
console.log("✓ dose grouping");

// 2b. v2 pure helpers: report math, sync events, photo/push helpers, demo seed
const COLORS = ["#0f766e", "#b45309", "#1d4ed8", "#be185d", "#6d28d9", "#15803d", "#b91c1c", "#0369a1"];
const dayKey = new Function("todayKey", `${grab("dayKey")}; return dayKey;`)(todayKey);
const computeReport = new Function("dayKey", "todayKey", `${grab("computeReport")}; return computeReport;`)(dayKey, todayKey);
const eventsFromTaken = new Function(`${grab("eventsFromTaken")}; return eventsFromTaken;`)();
const takenFromEvents = new Function(`${grab("takenFromEvents")}; return takenFromEvents;`)();
const normalizeStock = new Function(`${grab("normalizeStock")}; return normalizeStock;`)();
const refillThreshold = new Function("normalizeStock", `${grab("refillThreshold")}; return refillThreshold;`)(normalizeStock);
const sanitizeMeds = new Function("COLORS", "normalizeStock", "refillThreshold",
  `${grab("sanitizeMeds")}; return sanitizeMeds;`)(COLORS, normalizeStock, refillThreshold);
const I18N = new Function(`${src.match(/const I18N = \{[\s\S]*?\n\};/)[0]}; return I18N;`)();
const translate = new Function(`${grab("translate")}; return translate;`)();
const confidenceText = new Function("I18N", "translate", `${grab("confidenceText")}; return confidenceText;`)(I18N, translate);
const scaledSize = new Function(`${grab("scaledSize")}; return scaledSize;`)();
const urlBase64ToUint8Array = new Function(`${grab("urlBase64ToUint8Array")}; return urlBase64ToUint8Array;`)();
let uidN = 0;
const demoState = new Function("COLORS", "uid", "dayKey", `${grab("demoState")}; return demoState;`)(
  COLORS, () => `demo${++uidN}`, dayKey);

for (const hour of [10, 22]) {
  const now = new Date(); now.setHours(hour, 0, 0, 0);
  const demo = demoState(now);
  assert.equal(demo.meds.length, 5, "demo has 5 medicines");
  const r = computeReport(demo.meds, demo.taken, now);
  assert(r.pct >= 90 && r.pct <= 93, `demo adherence ~92%, got ${r.pct}% at ${hour}:00`);
  assert.equal(r.missed.length, 4, "demo has 4 missed doses (two evenings)");
  assert(r.missed.every((x) => ["18:00", "21:30"].includes(x.time)), "demo misses are all evening/bedtime");
  assert.equal(r.days.length, 7);
  assert.equal(r.perMed.length, 5);
}
console.log("✓ demo seed + weekly report (~92%, two missed evenings)");

const takenMap = { "2026-12-12|a1|08:00": true, "2026-12-12|a1|21:30": true, "2026-12-11|b2|12:30": false };
const events = eventsFromTaken(takenMap);
assert.deepEqual(events, [
  { date: "2026-12-12", medId: "a1", time: "08:00", taken: true },
  { date: "2026-12-12", medId: "a1", time: "21:30", taken: true },
]);
assert.deepEqual(takenFromEvents(events), { "2026-12-12|a1|08:00": true, "2026-12-12|a1|21:30": true });
assert.equal(eventsFromTaken(takenMap, "2026-12-13").length, 0, "old events pruned from sync payload");
assert.deepEqual(takenFromEvents({ "2026-12-12|a1|08:00": true }), { "2026-12-12|a1|08:00": true }, "object-form events tolerated");
assert.deepEqual(sanitizeMeds([{ id: 7, name: "X", times: ["8am", "08:00"], color: "red" }, { name: "" }, null]),
  [{ id: "7", name: "X", dose: "", note: "", color: COLORS[0], times: ["08:00"] }]);
console.log("✓ sync events round-trip + med sanitising");

assert.match(confidenceText(0.95), /quite confident \(95%\)/);
assert.match(confidenceText(72), /Fairly confident \(72%\)/, "0-100 confidence tolerated");
assert.match(confidenceText(0.3), /Not very sure/);
assert.deepEqual(scaledSize(4000, 3000), { w: 1280, h: 960 });
assert.deepEqual(scaledSize(800, 600), { w: 800, h: 600 });
const vapidBytes = Buffer.from([4, 1, 2, 250, 251, 252]);
assert.deepEqual([...urlBase64ToUint8Array(vapidBytes.toString("base64url"))], [...vapidBytes]);
console.log("✓ confidence wording, image scaling, VAPID key decoding");

// 2c. PWA assets: manifest, service worker, icons
const manifest = JSON.parse(readFileSync(new URL("./manifest.webmanifest", import.meta.url), "utf8"));
assert.equal(manifest.short_name, "MediDay");
assert.equal(manifest.display, "standalone");
assert(manifest.icons.some((i) => i.sizes === "192x192"));
assert(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
for (const icon of manifest.icons) {
  const png = readFileSync(new URL(`./${icon.src}`, import.meta.url));
  assert.equal(png.subarray(1, 4).toString(), "PNG", `${icon.src} is a PNG`);
  const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  assert.equal(`${w}x${h}`, icon.sizes, `${icon.src} dimensions match manifest`);
}
const sample = readFileSync(new URL("./icons/sample-label.png", import.meta.url));
assert.equal(sample.subarray(1, 4).toString(), "PNG", "sample label is a PNG");
const sw = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
for (const needle of ['addEventListener("push"', 'addEventListener("notificationclick"', "/api/", "showNotification"])
  assert(sw.includes(needle), `sw.js missing ${needle}`);
for (const needle of ["/api/household", "/api/state", "/api/checkoff", "/api/recognize",
  "/api/push/vapid", "/api/push/subscribe", "/api/push/unsubscribe", "/api/settings",
  'role: "family"', 'role: "patient"', "speechSynthesis", "SpeechRecognition",
  "serviceWorker.register", "?family="])
  assert(src.includes(needle), `app.js missing ${needle}`);
console.log("✓ PWA manifest, icons, service worker, API contract wiring");

// 2d. v3: i18n parity + audit, stock, voice helpers, settings, zh demo
assert.deepEqual(Object.keys(I18N.zh).sort(), Object.keys(I18N.en).sort(),
  "zh and en dictionaries must have identical keys");
const detectLang = new Function(`${grab("detectLang")}; return detectLang;`)();
assert.equal(detectLang(null, "zh-CN"), "zh");
assert.equal(detectLang(null, "en-US"), "en", "non-zh browsers default to English");
assert.equal(detectLang("en", "zh-CN"), "en", "saved choice wins");
assert.equal(translate(I18N, "zh", "voiceSay", { name: "氨氯地平" }), "该吃氨氯地平了");
assert.equal(translate(I18N, "en", "voiceSay", { name: "Amlodipine" }), "Time to take Amlodipine");
assert.match(confidenceText(0.95, "zh"), /比较有把握/);
// audit: every t("key") in app.js and data-i18n key in index.html exists in both dicts
const htmlSrc = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const usedKeys = new Set([
  ...[...src.matchAll(/\bt\("([A-Za-z0-9]+)"/g)].map((m) => m[1]),
  ...[...htmlSrc.matchAll(/data-i18n(?:-html|-aria|-ph)?="([A-Za-z0-9]+)"/g)].map((m) => m[1]),
]);
usedKeys.delete("group"); // dynamic: t("group" + groupOf(time)) -> groupMorning/...
for (const k of ["groupMorning", "groupMidday", "groupEvening", "groupBedtime",
                 "tour1Title", "tour5Body", "textNormal", "textBigger", "textBiggest"])
  assert(k in I18N.en && k in I18N.zh, `missing dynamic key ${k}`);
for (const k of usedKeys) {
  assert(k in I18N.en, `missing en string: ${k}`);
  assert(k in I18N.zh, `missing zh string: ${k}`);
}
console.log(`✓ i18n parity + audit (${usedKeys.size} keys used, all present in en+zh)`);

const isLowStock = new Function("normalizeStock", "refillThreshold", `${grab("isLowStock")}; return isLowStock;`)(normalizeStock, refillThreshold);
const stockAfter = new Function("normalizeStock", `${grab("stockAfter")}; return stockAfter;`)(normalizeStock);
const lowStockMeds = new Function("isLowStock", `${grab("lowStockMeds")}; return lowStockMeds;`)(isLowStock);
assert.equal(normalizeStock(""), null);
assert.equal(normalizeStock(null), null);
assert.equal(normalizeStock(3.9), 3);
assert.equal(isLowStock({ stock: 7 }), true, "default threshold 7");
assert.equal(isLowStock({ stock: 8 }), false);
assert.equal(isLowStock({ stock: 2, refillAt: 1 }), false, "custom threshold");
assert.equal(isLowStock({ lowStock: true }), true, "server-computed flag honoured");
assert.equal(isLowStock({}), false, "untracked is never low");
assert.equal(stockAfter({ stock: 1 }, -1), 0);
assert.equal(stockAfter({ stock: 0 }, -1), 0, "never below zero");
assert.equal(stockAfter({}, -1), null, "untracked stays untracked");
assert.deepEqual(
  sanitizeMeds([{ id: "x", name: "X", times: ["08:00"], stock: 3, lowStock: true, addedAt: "2026-12-13T00:00:00Z" }])[0],
  { id: "x", name: "X", dose: "", note: "", color: COLORS[0], times: ["08:00"], stock: 3, refillAt: 7, lowStock: true, addedAt: "2026-12-13T00:00:00Z" },
  "sanitize preserves stock/refillAt/lowStock/addedAt");
const zhDemo = demoState(new Date(), "zh");
assert.equal(zhDemo.person, "王奶奶");
assert.equal(zhDemo.meds[0].name, "氨氯地平");
assert.equal(lowStockMeds(zhDemo.meds).length, 1, "demo shows exactly one low-stock medicine");
assert.equal(lowStockMeds(demoState(new Date(), "en").meds).length, 1);
console.log("✓ stock/refill helpers, sanitize, localised demo with one low-stock med");

const voicePhrase = new Function(`${grab("voicePhrase")}; return voicePhrase;`)();
const matchVoiceCommand = new Function(`${grab("matchVoiceCommand")}; return matchVoiceCommand;`)();
const pickVoiceDose = new Function(`${grab("pickVoiceDose")}; return pickVoiceDose;`)();
const announcementDue = new Function(`${grab("announcementDue")}; return announcementDue;`)();
const nextTextSize = new Function(`${grab("nextTextSize")}; return nextTextSize;`)();
assert.equal(voicePhrase("氨氯地平", "1片", "zh"), "该吃氨氯地平了，1片");
assert.equal(voicePhrase("Amlodipine", "", "en"), "Time to take Amlodipine");
for (const yes of ["吃了", "我吃过了", "done", "I took it", "Taken!"]) assert(matchVoiceCommand(yes), yes);
for (const no of ["", "hello", "what time is it", "还没吃"]) assert(!matchVoiceCommand(no), no || "(empty)");
assert.equal(pickVoiceDose([{ taken: true }, { taken: false, id: 2 }]).id, 2);
assert.equal(pickVoiceDose([{ taken: true }]), null);
// speak at due minute, repeat +5/+10 (3 total), then stop; late open within 1h still speaks once
assert.equal(announcementDue(480, 479, 0, null), false, "not before due");
assert.equal(announcementDue(480, 480, 0, null), true, "at due minute");
assert.equal(announcementDue(480, 484, 1, 480), false, "no repeat before 5 min");
assert.equal(announcementDue(480, 485, 1, 480), true, "repeat at +5");
assert.equal(announcementDue(480, 490, 2, 485), true, "repeat at +10");
assert.equal(announcementDue(480, 495, 3, 490), false, "stops after 3");
assert.equal(announcementDue(480, 530, 0, null), true, "opened late, within the hour");
assert.equal(announcementDue(480, 541, 0, null), false, "no nagging after an hour");
assert.deepEqual([0, 1, 2, 3].map(nextTextSize), [1, 2, 0, 1], "text size cycles 3 tiers");
console.log("✓ voice phrase/command/pick, announcement repeat pattern, text-size cycle");

const DEFAULT_SETTINGS = new Function(
  `${src.match(/const DEFAULT_SETTINGS = \{[\s\S]*?\};/)[0]}; return DEFAULT_SETTINGS;`)();
const normalizeSettings = new Function("DEFAULT_SETTINGS",
  `${grab("normalizeSettings")}; return normalizeSettings;`)(DEFAULT_SETTINGS);
assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
assert.equal(normalizeSettings({ graceMinutes: 9999 }).graceMinutes, 720, "grace clamped");
assert.equal(normalizeSettings({ graceMinutes: 1 }).graceMinutes, 5);
assert.equal(normalizeSettings({ escalationMinutes: 0 }).escalationMinutes, 0, "escalation off stays off");
assert.equal(normalizeSettings({ quietStart: "bad" }).quietStart, "22:00");
assert.equal(normalizeSettings({ missedAlerts: false }).missedAlerts, false);
assert.equal(normalizeSettings({ locale: "zh" }).locale, "zh");
console.log("✓ alert settings normalisation (defaults, clamps, quiet hours)");

// 3. Build + HTTP smoke test
await new Promise((res, rej) => {
  const p = spawn("node", ["build.mjs"], { cwd: new URL(".", import.meta.url) });
  p.on("exit", (c) => (c === 0 ? res() : rej(new Error("build failed"))));
});
const server = spawn("node", ["serve.mjs"], { cwd: new URL(".", import.meta.url) });
try {
  await new Promise((r) => setTimeout(r, 600));
  for (const path of ["/", "/styles.css", "/app.js", "/sw.js", "/manifest.webmanifest",
    "/icons/icon-192.png", "/icons/icon-512.png", "/icons/sample-label.png"]) {
    const r = await fetch(`http://localhost:8788${path}`);
    assert.equal(r.status, 200, `${path} should serve`);
    const body = await r.arrayBuffer();
    assert(body.byteLength > 300, `${path} should have content`);
  }
  const html = await (await fetch("http://localhost:8788/")).text();
  for (const needle of ["MediDay", "dose-groups", "week-table-wrap", "med-dialog", "share-dialog",
    "family-sync", "reminders", "report-body", "photo-input", "manifest.webmanifest", "data-tour",
    "family-alerts", "alert-settings", "voice-banner", "stock-banner", "tour-overlay",
    "btn-guided-tour", "f-stock", "btn-voice-check", "data-i18n"])
    assert(html.includes(needle), `index.html missing ${needle}`);
  console.log("✓ build + HTTP smoke test (shell, PWA assets, sample label)");
} finally {
  server.kill();
}
console.log("\nAll MediDay self-checks passed.");
