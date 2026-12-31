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
  skipped: { [`${todayKey()}|a1|21:30`]: "unwell", "2020-01-01|a1|21:30": "out" },
  snoozed: { [`${todayKey()}|a1|08:00`]: "08:10", "2020-01-01|a1|08:00": "08:10" },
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
assert.deepEqual(back.skipped, { [`${todayKey()}|a1|21:30`]: "unwell" },
  "today's skip + reason travel in the snapshot link, older skips do not");
assert.deepEqual(back.snoozed, { [`${todayKey()}|a1|08:00`]: "08:10" },
  "today's snooze travels in the snapshot link, older snoozes do not");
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
const SKIP_REASONS = new Function(`${src.match(/const SKIP_REASONS = \[[^\]]*\];/)[0]}; return SKIP_REASONS;`)();
const normalizeSkipReason = new Function("SKIP_REASONS", `${grab("normalizeSkipReason")}; return normalizeSkipReason;`)(SKIP_REASONS);
const normalizeExpiry = new Function(`${grab("normalizeExpiry")}; return normalizeExpiry;`)();
const isPaused = new Function("normalizeExpiry", `${grab("isPaused")}; return isPaused;`)(normalizeExpiry);
const pausedMeds = new Function("isPaused", `${grab("pausedMeds")}; return pausedMeds;`)(isPaused);
const sanitizeSkipped = new Function("normalizeSkipReason", `${grab("sanitizeSkipped")}; return sanitizeSkipped;`)(normalizeSkipReason);
const computeReport = new Function("dayKey", "todayKey", "normalizeExpiry", "isPaused", "normalizeSkipReason",
  `${grab("computeReport")}; return computeReport;`)(dayKey, todayKey, normalizeExpiry, isPaused, normalizeSkipReason);
const normalizeTakenAt = new Function(`${grab("normalizeTakenAt")}; return normalizeTakenAt;`)();
const normalizeSnooze = new Function(`${grab("normalizeSnooze")}; return normalizeSnooze;`)();
const eventsFromTaken = new Function("normalizeTakenAt", "normalizeSkipReason", "normalizeSnooze", `${grab("eventsFromTaken")}; return eventsFromTaken;`)(normalizeTakenAt, normalizeSkipReason, normalizeSnooze);
const snoozedFromEvents = new Function("normalizeSnooze", `${grab("snoozedFromEvents")}; return snoozedFromEvents;`)(normalizeSnooze);
const skippedFromEvents = new Function("normalizeSkipReason", `${grab("skippedFromEvents")}; return skippedFromEvents;`)(normalizeSkipReason);
const takenAtFromEvents = new Function("normalizeTakenAt", `${grab("takenAtFromEvents")}; return takenAtFromEvents;`)(normalizeTakenAt);
const takenFromEvents = new Function(`${grab("takenFromEvents")}; return takenFromEvents;`)();
const normalizeStock = new Function(`${grab("normalizeStock")}; return normalizeStock;`)();
const refillThreshold = new Function("normalizeStock", `${grab("refillThreshold")}; return refillThreshold;`)(normalizeStock);
const normalizeIngredient = new Function(`${grab("normalizeIngredient")}; return normalizeIngredient;`)();
const sanitizeMeds = new Function("COLORS", "normalizeStock", "refillThreshold", "normalizeExpiry", "normalizeIngredient",
  `${grab("sanitizeMeds")}; return sanitizeMeds;`)(COLORS, normalizeStock, refillThreshold, normalizeExpiry, normalizeIngredient);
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
  assert.equal(Object.values(demo.skipped).length, 1, "demo has one skipped dose with a reason");
  assert.equal(Object.values(demo.skipped)[0], "unwell");
  const r = computeReport(demo.meds, demo.taken, now, demo.skipped);
  assert(r.pct >= 90 && r.pct <= 93, `demo adherence ~92%, got ${r.pct}% at ${hour}:00`);
  assert.equal(r.missed.length, 4, "demo has 4 missed doses (two evenings)");
  assert.equal(r.skipped, 1, "demo skip counted separately, not as missed");
  assert.equal(r.skippedList[0].reason, "unwell");
  const rNoSkip = computeReport(demo.meds, demo.taken, now);
  assert.equal(rNoSkip.missed.length, 5, "without the skip record that dose would read as missed");
  assert.equal(rNoSkip.due, r.due + 1, "skipped dose is excluded from the adherence denominator");
  assert(r.missed.every((x) => ["18:00", "21:30"].includes(x.time)), "demo misses are all evening/bedtime");
  assert.equal(r.days.length, 7);
  assert.equal(r.perMed.length, 5);
}
console.log("✓ demo seed + weekly report (~92%, two missed evenings, one recorded skip)");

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
                 "tour1Title", "tour5Body", "textNormal", "textBigger", "textBiggest",
                 "reasonDoctor", "reasonUnwell", "reasonOut", "reasonOther"])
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

const expiryStatus = new Function("normalizeExpiry", `${grab("expiryStatus")}; return expiryStatus;`)(normalizeExpiry);
const expiryMeds = new Function("expiryStatus", `${grab("expiryMeds")}; return expiryMeds;`)(expiryStatus);
assert.equal(normalizeExpiry("2027-01-31"), "2027-01-31");
assert.equal(normalizeExpiry("2027-02-30"), null, "impossible date rejected");
assert.equal(normalizeExpiry("31/01/2027"), null);
assert.equal(normalizeExpiry(null), null);
assert.equal(sanitizeMeds([{ id: "e1", name: "Y", times: ["08:00"], expires: "2027-05-01" }])[0].expires, "2027-05-01");
assert.equal(sanitizeMeds([{ id: "e2", name: "Y", times: ["08:00"], expires: "garbage" }])[0].expires, undefined);
const expNow = new Date(2026, 11, 19);
assert.deepEqual(expiryStatus({ expires: "2026-12-18" }, expNow), { expires: "2026-12-18", days: -1, level: "expired" });
assert.equal(expiryStatus({ expires: "2026-12-19" }, expNow).level, "soon", "expiry day itself still usable, warned");
assert.equal(expiryStatus({ expires: "2027-01-18" }, expNow).days, 30);
assert.equal(expiryStatus({ expires: "2027-01-18" }, expNow).level, "soon", "30-day warning window");
assert.equal(expiryStatus({ expires: "2027-01-19" }, expNow).level, "ok");
assert.equal(expiryStatus({}, expNow), null, "no expiry date = no warning");
assert.equal(expiryMeds([{ expires: "2026-12-01" }, { expires: "2028-01-01" }, {}], expNow).length, 1);
console.log("✓ expiry helpers (30-day warning, expiry-day usable, bad dates rejected)");

// 2d. safety checks: taken-at time, early-dose guard, duplicate med, miss pattern
const earlyDoseMinutes = new Function(`${grab("earlyDoseMinutes")}; return earlyDoseMinutes;`)();
const normalizeMedName = new Function(`${grab("normalizeMedName")}; return normalizeMedName;`)();
const findDuplicateMed = new Function("normalizeMedName", `${grab("findDuplicateMed")}; return findDuplicateMed;`)(normalizeMedName);
const keyToDate = new Function(`${grab("keyToDate")}; return keyToDate;`)();
const missPattern = new Function("groupOf", "keyToDate", `${grab("missPattern")}; return missPattern;`)(groupOf, keyToDate);
assert.equal(normalizeTakenAt("08:03"), "08:03");
assert.equal(normalizeTakenAt("24:00"), null);
assert.equal(normalizeTakenAt("8:03"), null);
assert.equal(normalizeTakenAt(null), null);
const at8 = new Date(2026, 11, 22, 8, 0);
assert.equal(earlyDoseMinutes("21:30", at8), 810, "bedtime dose ticked at 8am is very early");
assert.equal(earlyDoseMinutes("09:30", at8), 0, "exactly 90 minutes early is allowed without asking");
assert.equal(earlyDoseMinutes("09:31", at8), 91);
assert.equal(earlyDoseMinutes("07:00", at8), 0, "overdue dose never triggers the early guard");
assert.equal(normalizeMedName(" Amlodipine 5mg "), "amlodipine5mg");
assert.equal(findDuplicateMed([{ id: "1", name: "Amlodipine" }], " amlodipine ").id, "1");
assert.equal(findDuplicateMed([{ id: "1", name: "氨氯地平" }], "氨氯地平片"), null, "different name is not a duplicate");
assert.equal(findDuplicateMed([{ id: "1", name: "Amlodipine" }], "Amlodipine", "1"), null, "editing itself is not a duplicate");
// duplicate-ingredient guard: same ingredient under another brand, both directions
const findIngredientClash = new Function("normalizeMedName", "normalizeIngredient",
  `${grab("findIngredientClash")}; return findIngredientClash;`)(normalizeMedName, normalizeIngredient);
const cabinet = [{ id: "1", name: "Norvasc", ingredient: "amlodipine" }, { id: "2", name: "Metformin" }];
assert.equal(findIngredientClash(cabinet, "络活喜", " Amlodipine ").id, "1", "same ingredient, different brand");
assert.equal(findIngredientClash(cabinet, "Amlodipine", "").id, "1", "new name matches existing ingredient");
assert.equal(findIngredientClash(cabinet, "BrandX", "metformin").id, "2", "new ingredient matches existing name");
assert.equal(findIngredientClash(cabinet, "Aspirin", "aspirin"), null, "no clash, no warning");
assert.equal(findIngredientClash(cabinet, "Norvasc", "amlodipine", "1"), null, "editing itself is not a clash");
assert.equal(findIngredientClash(cabinet, "络活喜", "氨氯地平"), null, "different language spelling is not guessed at");
assert.equal(normalizeIngredient("  amlodipine  "), "amlodipine");
assert.equal(normalizeIngredient(42), "");
assert.equal(sanitizeMeds([{ id: "i1", name: "Norvasc", times: ["08:00"], ingredient: " amlodipine " }])[0].ingredient, "amlodipine");
assert.equal(sanitizeMeds([{ id: "i2", name: "X", times: ["08:00"], ingredient: 42 }])[0].ingredient, undefined);
const miss = (date, name, time) => ({ date, med: { name }, time });
assert.equal(missPattern([miss("2026-12-20", "A", "08:00"), miss("2026-12-21", "A", "08:00")]), null, "2 misses is not a pattern");
assert.deepEqual(
  missPattern([miss("2026-12-18", "Eye drops", "21:30"), miss("2026-12-19", "Eye drops", "12:30"),
    miss("2026-12-20", "Eye drops", "21:30"), miss("2026-12-21", "Amlodipine", "08:00")]),
  { kind: "med", key: "Eye drops", count: 3, total: 4 });
assert.deepEqual(
  missPattern([miss("2026-12-18", "A", "21:30"), miss("2026-12-19", "B", "22:00"),
    miss("2026-12-20", "C", "21:00"), miss("2026-12-21", "D", "08:00")]),
  { kind: "group", key: "Bedtime", count: 3, total: 4 });
assert.equal(missPattern([miss("2026-12-18", "A", "08:00"), miss("2026-12-19", "B", "12:30"),
  miss("2026-12-20", "C", "18:00"), miss("2026-12-21", "D", "21:30")]), null, "scattered misses claim no pattern");
const evAt = eventsFromTaken({ "2026-12-22|a1|08:00": true }, "", { "2026-12-22|a1|08:00": "08:03" });
assert.equal(evAt[0].takenAt, "08:03", "taken-at travels in sync events");
assert.deepEqual(takenAtFromEvents(evAt), { "2026-12-22|a1|08:00": "08:03" });
assert.deepEqual(takenAtFromEvents([{ date: "2026-12-22", medId: "a1", time: "08:00", takenAt: "99:99" }]), {}, "garbage taken-at dropped");
console.log("✓ safety checks (taken-at, early-dose guard, duplicate med + ingredient, miss pattern)");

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
assert.equal(pickVoiceDose([{ taken: false, skipped: "unwell" }, { taken: false, id: 3 }]).id, 3,
  "voice check-off never ticks a skipped dose");
assert.equal(pickVoiceDose([{ taken: false, skipped: "out" }]), null);
// speak at due minute, repeat +5/+10 (3 total), then stop; late open within 1h still speaks once
assert.equal(announcementDue(480, 479, 0, null), false, "not before due");
assert.equal(announcementDue(480, 480, 0, null), true, "at due minute");
assert.equal(announcementDue(480, 484, 1, 480), false, "no repeat before 5 min");
assert.equal(announcementDue(480, 485, 1, 480), true, "repeat at +5");
assert.equal(announcementDue(480, 490, 2, 485), true, "repeat at +10");
assert.equal(announcementDue(480, 495, 3, 490), false, "stops after 3");
assert.equal(announcementDue(480, 530, 0, null), true, "opened late, within the hour");
assert.equal(announcementDue(480, 541, 0, null), false, "no nagging after an hour");
assert.equal(announcementDue(480, 485, 0, null, 490), false, "snoozed: silent until the snoozed time");
assert.equal(announcementDue(480, 490, 0, null, 490), true, "snoozed: speaks again at the snoozed time");
assert.equal(pickVoiceDose([{ taken: false, snoozeActive: true }, { taken: false, id: 4 }]).id, 4,
  "voice check-off never ticks a snoozed dose");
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


// 2e. Skip this dose + pause a medicine: reason codes, pause window
// boundaries, report exclusion, miss-pattern immunity, sync round-trip.
assert.deepEqual(SKIP_REASONS, ["doctor", "unwell", "out", "other"]);
for (const r of SKIP_REASONS) assert.equal(normalizeSkipReason(r), r);
for (const bad of ["forgot", "", null, undefined, 42, "DOCTOR"]) assert.equal(normalizeSkipReason(bad), null);
assert.deepEqual(
  sanitizeSkipped({ "2026-12-25|a|08:00": "doctor", "2026-12-25|b|08:00": "nope", junk: "out" }),
  { "2026-12-25|a|08:00": "doctor" }, "only dated keys with known reasons survive");
const pauseMed = { pausedFrom: "2026-12-24", pausedUntil: "2026-12-27" };
assert.equal(isPaused(pauseMed, "2026-12-23"), false, "day before pause: normal");
assert.equal(isPaused(pauseMed, "2026-12-24"), true, "pause start day: paused");
assert.equal(isPaused(pauseMed, "2026-12-27"), true, "pausedUntil day itself: still paused");
assert.equal(isPaused(pauseMed, "2026-12-28"), false, "day after: resumed automatically, stale fields ignored");
assert.equal(isPaused({ pausedUntil: "2026-12-27" }, "2026-12-25"), true, "until-only still pauses today");
assert.equal(isPaused({ pausedFrom: "2026-12-24", pausedUntil: "garbage" }, "2026-12-25"), false);
assert.equal(isPaused({}, "2026-12-25"), false);
assert.equal(pausedMeds([{ id: "a", ...pauseMed }, { id: "b" }], "2026-12-25").length, 1);
assert.equal(sanitizeMeds([{ id: "p1", name: "P", times: ["08:00"], pausedFrom: "2026-12-24", pausedUntil: "2026-12-27" }])[0].pausedUntil, "2026-12-27");
assert.equal(sanitizeMeds([{ id: "p2", name: "P", times: ["08:00"], pausedUntil: "next week" }])[0].pausedUntil, undefined,
  "garbage pause date dropped in sanitize");
// sync: skip travels as taken:false + skipped + reason; taken wins ties
const skipEvents = eventsFromTaken(
  { "2026-12-25|a|08:00": true, "2026-12-25|b|08:00": true }, "", {},
  { "2026-12-25|b|08:00": "out", "2026-12-25|c|21:30": "doctor", "2026-12-25|d|21:30": "bogus" });
assert.deepEqual(skipEvents, [
  { date: "2026-12-25", medId: "a", time: "08:00", taken: true },
  { date: "2026-12-25", medId: "b", time: "08:00", taken: true },
  { date: "2026-12-25", medId: "c", time: "21:30", taken: false, skipped: true, skipReason: "doctor" },
], "bogus reason never syncs; taken wins over skip");
assert.deepEqual(skippedFromEvents(skipEvents), { "2026-12-25|c|21:30": "doctor" });
assert.deepEqual(takenFromEvents(skipEvents), { "2026-12-25|a|08:00": true, "2026-12-25|b|08:00": true },
  "skipped event is never read back as taken");
assert.deepEqual(skippedFromEvents([{ date: "2026-12-25", medId: "c", time: "21:30", taken: true, skipped: true, skipReason: "out" }]), {},
  "taken+skipped event reads as taken only");
// report: 3 evening skips + 1 miss + 2 taken over the past 6 days
const repNow = new Date(2026, 11, 25, 12, 0);
const nightMed = [{ id: "n", name: "Night", times: ["21:30"] }];
const repTaken = { "2026-12-19|n|21:30": true, "2026-12-20|n|21:30": true };
const repSkipped = {
  "2026-12-21|n|21:30": "unwell", "2026-12-22|n|21:30": "unwell", "2026-12-23|n|21:30": "doctor",
};
const rep = computeReport(nightMed, repTaken, repNow, repSkipped);
assert.equal(rep.due, 3, "skips excluded from denominator (2 taken + 1 missed)");
assert.equal(rep.taken, 2);
assert.equal(rep.skipped, 3, "skips counted separately");
assert.equal(rep.missed.length, 1, "only the real miss is missed");
assert.equal(rep.missed[0].date, "2026-12-24");
assert.equal(rep.pct, 67);
assert.equal(rep.perMed[0].skipped, 3);
assert.equal(missPattern(rep.missed), null, "3 same-time skips must not become a miss pattern");
// report: pause window days excluded entirely, before/after count normally
const pausedRep = computeReport(
  [{ id: "a", name: "A", times: ["08:00"], pausedFrom: "2026-12-23", pausedUntil: "2026-12-25" }],
  { "2026-12-19|a|08:00": true, "2026-12-20|a|08:00": true, "2026-12-21|a|08:00": true, "2026-12-22|a|08:00": true },
  repNow, {});
assert.equal(pausedRep.due, 4, "paused days 23-25 excluded from report");
assert.equal(pausedRep.pct, 100);
assert.equal(pausedRep.missed.length, 0, "paused days are never missed");
const resumedRep = computeReport(
  [{ id: "a", name: "A", times: ["08:00"], pausedFrom: "2026-12-20", pausedUntil: "2026-12-21" }],
  { "2026-12-19|a|08:00": true, "2026-12-22|a|08:00": true, "2026-12-23|a|08:00": true,
    "2026-12-24|a|08:00": true, "2026-12-25|a|08:00": true },
  repNow, {});
assert.equal(resumedRep.due, 5, "after resume the med counts again (7 days - 2 paused)");
assert.equal(resumedRep.pct, 100);
console.log("✓ skip/pause (reasons, window boundaries, report exclusion, sync round-trip)");

// 2c0. Snooze: 10-minute remind-again, capped at dose+60, sync round-trip.
const SNOOZE_MINUTES = new Function(`${src.match(/const SNOOZE_MINUTES = \d+;/)[0]}; return SNOOZE_MINUTES;`)();
const SNOOZE_MAX_AFTER_DOSE = new Function(`${src.match(/const SNOOZE_MAX_AFTER_DOSE = \d+;/)[0]}; return SNOOZE_MAX_AFTER_DOSE;`)();
const snoozeTarget = new Function("SNOOZE_MINUTES", "SNOOZE_MAX_AFTER_DOSE",
  `${grab("snoozeTarget")}; return snoozeTarget;`)(SNOOZE_MINUTES, SNOOZE_MAX_AFTER_DOSE);
const sanitizeSnoozed = new Function("normalizeSnooze", `${grab("sanitizeSnoozed")}; return sanitizeSnoozed;`)(normalizeSnooze);
const at = (h, m) => new Date(2026, 11, 28, h, m);
assert.equal(snoozeTarget("08:00", at(8, 0)), "08:10", "due now: remind in 10 minutes");
assert.equal(snoozeTarget("08:00", at(8, 45)), "08:55");
assert.equal(snoozeTarget("08:00", at(8, 55)), "09:00", "capped at dose+60, never beyond");
assert.equal(snoozeTarget("08:00", at(9, 0)), null, "at the cap: no more snoozing, dose cannot be buried");
assert.equal(snoozeTarget("08:00", at(7, 59)), null, "not due yet: nothing to snooze");
assert.equal(snoozeTarget("23:30", at(23, 55)), "23:59", "never rolls past midnight");
assert.equal(normalizeSnooze("08:10"), "08:10");
assert.equal(normalizeSnooze("24:10"), null);
assert.deepEqual(sanitizeSnoozed({ "2026-12-28|a|08:00": "08:10", "2026-12-28|b|08:00": "soon", junk: "08:10" }),
  { "2026-12-28|a|08:00": "08:10" }, "only dated keys with real times survive");
const snoozeEvents = eventsFromTaken(
  { "2026-12-28|a|08:00": true }, "", {}, { "2026-12-28|b|08:00": "out" },
  { "2026-12-28|c|08:00": "08:10", "2026-12-28|a|08:00": "08:10", "2026-12-28|b|08:00": "08:10", "2026-12-28|d|08:00": "garbage" });
assert.deepEqual(snoozeEvents, [
  { date: "2026-12-28", medId: "a", time: "08:00", taken: true },
  { date: "2026-12-28", medId: "b", time: "08:00", taken: false, skipped: true, skipReason: "out" },
  { date: "2026-12-28", medId: "c", time: "08:00", taken: false, snoozedUntil: "08:10" },
], "snooze syncs as its own event; taken/skipped win; garbage never syncs");
assert.deepEqual(snoozedFromEvents(snoozeEvents), { "2026-12-28|c|08:00": "08:10" });
assert.deepEqual(takenFromEvents(snoozeEvents), { "2026-12-28|a|08:00": true },
  "snoozed event is never read back as taken");
console.log("✓ snooze (10-minute remind-again, dose+60 cap, sync round-trip)");

// 2c. Family-link QR code: known-answer matrix (verified 2026-12-16 by
// decoding the rendered matrix with zxing-cpp: family URL, plain URL,
// UTF-8 text, 150-byte and 213-byte payloads all read back exactly),
// capacity limits, and SVG output.
const qrBlock = src.match(/const QR_M_TABLE[\s\S]*?\nfunction qrSvg[\s\S]*?\n}/)[0];
const escForQr = (v) => String(v ?? "").replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const { qrMatrix, qrSvg } = new Function("esc",
  `${qrBlock}; return { qrMatrix, qrSvg };`)(escForQr);
const familyQr = qrMatrix("https://mediday.amplify.app/?family=ABC123");
assert.equal(familyQr.version, 3);
assert.equal(familyQr.size, 29);
assert.equal(familyQr.modules[0].join(""), "11111110011000011101101111111",
  "QR top row matches the decoder-verified matrix");
assert.equal(familyQr.modules[28].join(""), "11111110110000010101011100100",
  "QR bottom row matches the decoder-verified matrix");
assert.equal(qrMatrix("y".repeat(213)).version, 10, "213 bytes fits version 10-M");
assert.equal(qrMatrix("z".repeat(214)), null, "214 bytes is refused, not truncated");
assert.equal(qrMatrix("王奶奶").version, 1, "9 UTF-8 bytes fits version 1");
assert.equal(qrMatrix("王奶奶的药").version, 2, "15 UTF-8 bytes needs version 2");
const svg = qrSvg("https://mediday.amplify.app/?family=ABC123", 'QR "family"');
assert(svg.includes('role="img"') && svg.includes("&quot;family&quot;"),
  "QR SVG is labelled and escapes the label");
assert.equal(qrSvg("z".repeat(214), "x"), "", "oversized text renders no QR");
console.log("✓ family-link QR (decoder-verified matrix, capacity, SVG label)");

// 2e. Change log + pharmacy list: plain-words diff family can check,
// and the copyable refill/expiry list (never says how much to buy).
const CHANGE_KINDS = new Function(`${src.match(/const CHANGE_KINDS = \[[^\]]*\];/)[0]}; return CHANGE_KINDS;`)();
const CHANGE_FIELDS = new Function(`${src.match(/const CHANGE_FIELDS = \[[^\]]*\];/)[0]}; return CHANGE_FIELDS;`)();
const CHANGES_MAX = new Function(`${src.match(/const CHANGES_MAX = \d+;/)[0]}; return CHANGES_MAX;`)();
const diffMed = new Function("CHANGE_FIELDS", "normalizeIngredient", "normalizeExpiry",
  `${grab("diffMed")}; return diffMed;`)(CHANGE_FIELDS, normalizeIngredient, normalizeExpiry);
const sanitizeChanges = new Function("CHANGE_KINDS", "CHANGE_FIELDS", "CHANGES_MAX", "normalizeExpiry", "normalizeTakenAt",
  `${grab("sanitizeChanges")}; return sanitizeChanges;`)(CHANGE_KINDS, CHANGE_FIELDS, CHANGES_MAX, normalizeExpiry, normalizeTakenAt);
const makeChange = new Function(`${grab("makeChange")}; return makeChange;`)();
const appendChange = new Function("sanitizeChanges", `${grab("appendChange")}; return appendChange;`)(sanitizeChanges);
const baseMed = { name: "Metformin", dose: "1 tablet · 250 mg", times: ["08:00"], note: "", ingredient: "metformin", stock: 20, refillAt: 7 };
assert.deepEqual(diffMed(baseMed, { ...baseMed }), [], "no edit, no log entry");
assert.deepEqual(diffMed(baseMed, { ...baseMed, stock: 19 }), [], "stock moves with ticks, never logged");
assert.deepEqual(diffMed(baseMed, { ...baseMed, dose: "1 tablet · 500 mg", times: ["18:00", "08:00"] }),
  [{ field: "dose", from: "1 tablet · 250 mg", to: "1 tablet · 500 mg" },
   { field: "times", from: "08:00", to: "08:00, 18:00" }],
  "dose and times diff in plain values, times sorted");
assert.deepEqual(diffMed(baseMed, { ...baseMed, note: "Take with food", expires: "2027-05-01" }).map((d) => d.field),
  ["note", "expires"], "new note/expiry recorded from empty");
const entry = makeChange("changed", "Metformin", { details: diffMed(baseMed, { ...baseMed, dose: "2 tablets" }) },
  new Date(2026, 11, 31, 9, 5));
assert.deepEqual(entry, { date: "2026-12-31", time: "09:05", kind: "changed", name: "Metformin",
  details: [{ field: "dose", from: "1 tablet · 250 mg", to: "2 tablets" }] });
assert.deepEqual(sanitizeChanges([
  entry,
  { date: "2026-02-30", kind: "added", name: "Bad date" },
  { date: "2026-12-30", kind: "teleported", name: "Bad kind" },
  { date: "2026-12-30", kind: "paused", name: "X", until: "2027-01-03", time: "25:99",
    details: [{ field: "stock", from: "1", to: "2" }, { field: "dose", from: "a", to: "b" }] },
  "garbage", null,
]), [entry, { date: "2026-12-30", kind: "paused", name: "X", until: "2027-01-03",
  details: [{ field: "dose", from: "a", to: "b" }] }],
  "sanitize drops bad dates/kinds/fields, keeps known entries");
let log = [];
for (let i = 0; i < 25; i++) log = appendChange(log, makeChange("added", `Med${i}`, {}, new Date(2026, 11, 31)));
assert.equal(log.length, CHANGES_MAX, "change log capped");
assert.equal(log[log.length - 1].name, "Med24", "newest entries kept");
assert.equal(demoState(new Date(), "en").changes.length, 2, "demo shows the change log");
assert.equal(decodeShare(encodeShare({ person: "M", meds: [], taken: {}, takenAt: {}, skipped: {}, snoozed: {}, changes: [entry] })).changes[0].kind,
  "changed", "change log travels in the snapshot link");

const stockDaysLeft = new Function("normalizeStock", `${grab("stockDaysLeft")}; return stockDaysLeft;`)(normalizeStock);
const pharmacyItems = new Function("normalizeStock", "isLowStock", "stockDaysLeft", "expiryStatus",
  `${grab("pharmacyItems")}; return pharmacyItems;`)(normalizeStock, isLowStock, stockDaysLeft, expiryStatus);
const pharmacyListText = new Function("I18N", "translate", "pharmacyItems", "normalizeMedName",
  `${grab("pharmacyListText")}; return pharmacyListText;`)(I18N, translate, pharmacyItems, normalizeMedName);
const pharmNow = new Date(2026, 11, 31, 10, 0);
const pharmMeds = [
  { name: "Fine", dose: "1 tablet", times: ["08:00"], stock: 30, refillAt: 7 },
  { name: "SoonExpiry", dose: "1 drop", times: ["08:00"], expires: "2027-01-18" },
  { name: "Low", dose: "1 tablet · 20 mg", ingredient: "atorvastatin", times: ["21:30"], stock: 3, refillAt: 7 },
  { name: "Expired", dose: "1 capsule", times: ["08:00"], expires: "2026-12-01" },
  { name: "Out", dose: "1 tablet", times: ["08:00", "18:00"], stock: 0, refillAt: 7 },
  { name: "Untracked", dose: "", times: ["08:00"] },
];
assert.deepEqual(pharmacyItems(pharmMeds, pharmNow).map((i) => i.med.name),
  ["Out", "Expired", "Low", "SoonExpiry"],
  "pharmacy list: out first, then expired, low, expiring; fine/untracked excluded");
const pharmText = pharmacyListText(pharmMeds, "Margaret", pharmNow, "en");
assert.match(pharmText, /Margaret's pharmacy list — 2026-12-31/);
assert.match(pharmText, /- Out \(1 tablet\) — none left/);
assert.match(pharmText, /- Low \(1 tablet · 20 mg\) \[atorvastatin\] — only 3 left, about 3 days/);
assert.match(pharmText, /expires in 18 days \(2027-01-18\) — ask the pharmacist/);
assert.match(pharmText, /not medical advice/);
assert(!/Fine|Untracked/.test(pharmText), "only medicines needing attention are listed");
const pharmZh = pharmacyListText(pharmMeds, "王奶奶", pharmNow, "zh");
assert.match(pharmZh, /王奶奶的药房清单/);
assert.match(pharmZh, /只剩3片，约够3天/);
assert.equal(pharmacyItems(demoState(pharmNow, "en").meds, pharmNow).length, 2,
  "demo pharmacy list has the low-stock and expiring medicines");
console.log("✓ change log (plain-words diff, capped, sanitised) + pharmacy list (urgency order, en/zh)");

// 2d. Accessibility, measured from the stylesheet itself: WCAG contrast
// of every text colour pair, base type size, focus outline, tap targets.
const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const varOf = (name) => css.match(new RegExp(`--${name}:(#[0-9a-f]{6})`))[1];
const luminance = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const pairs = [
  ["ink on page", varOf("ink"), varOf("bg")],
  ["muted on page", varOf("muted"), varOf("bg")],
  ["white on teal button", "#ffffff", varOf("teal")],
  ["amber on page", varOf("amber"), varOf("bg")],
  ["danger on white", varOf("danger"), "#ffffff"],
  ["teal-dark on teal-soft", varOf("teal-dark"), varOf("teal-soft")],
];
for (const [name, fg, bg] of pairs)
  assert(contrast(fg, bg) >= 4.5, `${name} contrast ${contrast(fg, bg).toFixed(2)} < 4.5`);
assert(css.includes("--base:20px"), "base type is 20px before any text-size setting");
assert(css.includes("body.big-text{--base:24px}"), "large-text mode reaches 24px base");
assert(css.includes(":focus-visible{outline:4px"), "keyboard focus outline is 4px");
assert(css.includes("min-height:3.6rem"), "next-dose tick button is at least 3.6rem tall");
assert(css.includes("min-height:2.75rem"), "every button is at least 2.75rem (55px at 20px base) tall");
assert(css.includes("width:2.2rem;height:2.2rem"), "smallest tap target (remove-time) is 2.2rem = 44px");
console.log("✓ accessibility measured (6 colour pairs ≥4.5:1, 20–24px base, 4px focus, ≥44px targets)");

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
    "btn-guided-tour", "f-stock", "btn-voice-check", "data-i18n",
    "sync-qr", "share-qr", "print-qr", "f-expires", "offline-banner",
    "skip-dialog", "paused-banner", "f-pause-until", "pause-fieldset", "f-ingredient",
    "changes-list", "btn-pharmacy"])
    assert(html.includes(needle), `index.html missing ${needle}`);
  console.log("✓ build + HTTP smoke test (shell, PWA assets, sample label)");
} finally {
  server.kill();
}
console.log("\nAll MediDay self-checks passed.");
