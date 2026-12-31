/* MediDay v3 backend logic tests: missed-dose family alerts, escalation,
   quiet hours, dedupe, refill/stock crossing, settings, message text.
   Pure functions only (server/alerts.mjs) — no AWS, no database, no network.
   Run: npm run test:backend   (or: node test-backend.mjs) */
import assert from "node:assert";
import {
  DEFAULT_SETTINGS,
  isLowStock,
  isPaused,
  isQuietMinutes,
  missedMessage,
  normalizeAlertSettings,
  normalizeDateKey,
  normalizeSkipReason,
  effectiveDueMinutes,
  planDoseReminders,
  planMissedAlerts,
  planRefillAlerts,
  pruneDedupeKeys,
  refillMessage,
  validateChanges,
  validateState,
} from "./server/alerts.mjs";

let passed = 0;
const scenario = (name, fn) => {
  fn();
  passed++;
  console.log(`✓ ${name}`);
};

const S = (over = {}) => normalizeAlertSettings({ ...DEFAULT_SETTINGS, ...over });
const med = (over = {}) => ({ id: "m1", name: "降压药", dose: "1片", times: ["08:00"], ...over });
const plan = (over = {}) =>
  planMissedAlerts({
    meds: [med()],
    events: [],
    today: "2026-12-13",
    yesterday: "2026-12-12",
    nowMinutes: 9 * 60, // 09:00, exactly grace (60m) after the 08:00 dose
    settings: S(),
    alertedKeys: new Set(),
    ...over,
  });

// ---------- missed-dose detection ----------
scenario("no alert before the grace period ends (08:59 for an 08:00 dose)", () => {
  assert.equal(plan({ nowMinutes: 8 * 60 + 59 }).length, 0);
});
scenario("alert fires exactly at grace expiry (09:00), stage=missed", () => {
  const a = plan();
  assert.equal(a.length, 1);
  assert.equal(a[0].stage, "missed");
  assert.equal(a[0].key, "missed|2026-12-13|m1|08:00");
  assert.equal(a[0].overdueMinutes, 60);
});
scenario("checked-off dose never alerts", () => {
  const events = [{ medId: "m1", date: "2026-12-13", time: "08:00", taken: true }];
  assert.equal(plan({ events, nowMinutes: 12 * 60 }).length, 0);
});
scenario("untaken event (taken=false) still alerts", () => {
  const events = [{ medId: "m1", date: "2026-12-13", time: "08:00", taken: false }];
  assert.equal(plan({ events }).length, 1);
});
scenario("custom grace period is honoured (30 min)", () => {
  assert.equal(plan({ settings: S({ graceMinutes: 30 }), nowMinutes: 8 * 60 + 29 }).length, 0);
  assert.equal(plan({ settings: S({ graceMinutes: 30 }), nowMinutes: 8 * 60 + 30 }).length, 1);
});
scenario("missedAlerts=false disables family alerts entirely", () => {
  assert.equal(plan({ settings: S({ missedAlerts: false }), nowMinutes: 12 * 60 }).length, 0);
});
scenario("multiple meds/times bundle oldest-first", () => {
  const meds = [med(), med({ id: "m2", name: "Metformin", times: ["07:30", "12:30"] })];
  const a = plan({ meds, nowMinutes: 9 * 60 });
  assert.deepEqual(a.map((x) => `${x.time} ${x.med.id}`), ["07:30 m2", "08:00 m1"]);
});
scenario("invalid dose times are ignored, not fatal", () => {
  assert.equal(plan({ meds: [med({ times: ["8am", "25:00", "08:00"] })] }).length, 1);
});
scenario("dose before household creation never alerts (notBefore guard)", () => {
  const notBefore = { date: "2026-12-13", minutes: 8 * 60 + 30 };
  assert.equal(plan({ notBefore }).length, 0);
  assert.equal(plan({ notBefore: { date: "2026-12-12", minutes: 23 * 60 } }).length, 1);
});
scenario("stale dose (>16h overdue) does not alert late subscribers", () => {
  // Yesterday 08:00 dose, now today 07:00 = 23h overdue.
  const a = plan({ nowMinutes: 7 * 60, meds: [med({ times: ["08:00"] })] });
  assert.equal(a.length, 0);
});

// ---------- dedupe + escalation ----------
scenario("dedupe: same dose instance alerts only once", () => {
  const first = plan();
  const alerted = new Set(first.flatMap((a) => a.markKeys));
  assert.equal(plan({ alertedKeys: alerted, nowMinutes: 9 * 60 + 30 }).length, 0);
});
scenario("escalation fires 2h after the first alert, deduped separately", () => {
  const alerted = new Set(["missed|2026-12-13|m1|08:00"]);
  assert.equal(plan({ alertedKeys: alerted, nowMinutes: 10 * 60 + 59 }).length, 0);
  const a = plan({ alertedKeys: alerted, nowMinutes: 11 * 60 }); // 08:00+60+120
  assert.equal(a.length, 1);
  assert.equal(a[0].stage, "escalation");
  const after = new Set([...alerted, ...a.flatMap((x) => x.markKeys)]);
  assert.equal(plan({ alertedKeys: after, nowMinutes: 13 * 60 }).length, 0);
});
scenario("both stages due in one tick -> single escalation ping, both keys marked", () => {
  const a = plan({ nowMinutes: 11 * 60 + 30 }); // nothing sent yet (downtime)
  assert.equal(a.length, 1);
  assert.equal(a[0].stage, "escalation");
  assert.deepEqual(a[0].markKeys.sort(), [
    "esc|2026-12-13|m1|08:00",
    "missed|2026-12-13|m1|08:00",
  ]);
});
scenario("escalationMinutes=0 disables the second alert", () => {
  const alerted = new Set(["missed|2026-12-13|m1|08:00"]);
  assert.equal(
    plan({ settings: S({ escalationMinutes: 0 }), alertedKeys: alerted, nowMinutes: 15 * 60 }).length,
    0,
  );
});

// ---------- quiet hours ----------
scenario("quiet window 22:00-07:00 wraps midnight, end exclusive", () => {
  const s = S();
  assert.equal(isQuietMinutes(21 * 60 + 59, s), false);
  assert.equal(isQuietMinutes(22 * 60, s), true);
  assert.equal(isQuietMinutes(0, s), true);
  assert.equal(isQuietMinutes(6 * 60 + 59, s), true);
  assert.equal(isQuietMinutes(7 * 60, s), false);
});
scenario("evening dose alert is quiet-suppressed at 22:30", () => {
  const meds = [med({ times: ["21:30"] })];
  assert.equal(plan({ meds, nowMinutes: 22 * 60 + 30 }).length, 0);
});
scenario("quiet-suppressed evening dose catches up next morning as one escalation", () => {
  // Yesterday 21:30 dose; today 07:00. Overdue 570m >= grace+escalation.
  const meds = [med({ times: ["21:30"] })];
  const a = plan({ meds, nowMinutes: 7 * 60 });
  assert.equal(a.length, 1);
  assert.equal(a[0].stage, "escalation");
  assert.equal(a[0].date, "2026-12-12");
});
scenario("early-morning dose suppressed until quiet ends, then alerts", () => {
  const meds = [med({ times: ["05:30"] })];
  assert.equal(plan({ meds, nowMinutes: 6 * 60 + 30 }).length, 0); // grace met, quiet
  assert.equal(plan({ meds, nowMinutes: 7 * 60 }).length, 1);
});
scenario("quietHours=false alerts at night; custom window honoured", () => {
  const meds = [med({ times: ["21:30"] })];
  assert.equal(plan({ meds, settings: S({ quietHours: false }), nowMinutes: 22 * 60 + 30 }).length, 1);
  const s = S({ quietStart: "23:00", quietEnd: "06:00" });
  assert.equal(isQuietMinutes(22 * 60 + 30, s), false);
  assert.equal(isQuietMinutes(5 * 60, s), true);
});
scenario("equal quiet start/end means no quiet window", () => {
  assert.equal(isQuietMinutes(23 * 60, S({ quietStart: "22:00", quietEnd: "22:00" })), false);
});

// ---------- stock / refill ----------
scenario("untracked stock (null/absent) is never low, never alerts", () => {
  assert.equal(isLowStock(med({ stock: null })), false);
  assert.equal(isLowStock(med()), false);
  assert.equal(planRefillAlerts([med({ stock: null })], new Set(), S()).alerts.length, 0);
});
scenario("default refill threshold is 7: 8 pills fine, 7 alerts", () => {
  assert.equal(isLowStock(med({ stock: 8 })), false);
  assert.equal(isLowStock(med({ stock: 7 })), true);
  const { alerts } = planRefillAlerts([med({ stock: 7 })], new Set(), S());
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].key, "refill|m1");
});
scenario("custom refillAt threshold honoured; stock 0 is low", () => {
  assert.equal(isLowStock(med({ stock: 10, refillAt: 14 })), true);
  assert.equal(isLowStock(med({ stock: 0, refillAt: 7 })), true);
});
scenario("refill dedupe: 7 -> 6 -> 5 pills alerts once per crossing", () => {
  let alerted = new Set();
  let total = 0;
  for (const stock of [8, 7, 6, 5]) {
    const { alerts, keepKeys } = planRefillAlerts([med({ stock })], alerted, S());
    total += alerts.length;
    alerted = new Set([...keepKeys, ...alerts.map((a) => a.key)]);
  }
  assert.equal(total, 1);
});
scenario("refill re-arms after restock, next crossing alerts again", () => {
  let alerted = new Set(["refill|m1"]);
  // Restocked to 30: key dropped (re-armed), no alert.
  let r = planRefillAlerts([med({ stock: 30 })], alerted, S());
  assert.equal(r.alerts.length, 0);
  assert.equal(r.keepKeys.has("refill|m1"), false);
  alerted = r.keepKeys;
  // Drops to threshold again: alerts.
  r = planRefillAlerts([med({ stock: 7 })], alerted, S());
  assert.equal(r.alerts.length, 1);
});
scenario("refillAlerts=false: no push, but dedupe key still tracked/re-armed", () => {
  const off = S({ refillAlerts: false });
  const r = planRefillAlerts([med({ stock: 3 })], new Set(), off);
  assert.equal(r.alerts.length, 0);
  assert.equal(r.keepKeys.has("refill|m1"), true);
});
scenario("removed/untracked med drops its refill dedupe key", () => {
  const r = planRefillAlerts([], new Set(["refill|gone"]), S());
  assert.equal(r.keepKeys.size, 0);
});

// ---------- settings + validation ----------
scenario("settings normalization clamps and defaults bad input", () => {
  const s = normalizeAlertSettings({
    graceMinutes: 99999, escalationMinutes: -5, quietStart: "9pm",
    locale: "zh-CN", missedAlerts: "yes",
  });
  assert.equal(s.graceMinutes, 720);
  assert.equal(s.escalationMinutes, 15);
  assert.equal(s.quietStart, "22:00");
  assert.equal(s.locale, "zh");
  assert.equal(s.missedAlerts, true);
  assert.deepEqual(normalizeAlertSettings(null), { ...DEFAULT_SETTINGS });
  assert.equal(normalizeAlertSettings({ escalationMinutes: 0 }).escalationMinutes, 0);
});
scenario("validateState accepts stock/refillAt contract, rejects garbage", () => {
  assert.equal(validateState([med({ stock: 12, refillAt: 7 })], []), null);
  assert.equal(validateState([med({ stock: null })], []), null);
  assert.match(validateState([med({ stock: -1 })], []), /stock/);
  assert.match(validateState([med({ stock: "12" })], []), /stock/);
  assert.match(validateState([med({ refillAt: 100000 })], []), /refillAt/);
  assert.equal(validateState([med({ expires: "2027-01-31" })], []), null);
  assert.equal(validateState([med({ expires: null })], []), null);
  assert.match(validateState([med({ expires: "31/01/2027" })], []), /expires/);
  assert.match(validateState([med({ expires: "2027-02-30" })], []), /expires/);
  assert.equal(validateState([], [{ date: "2026-12-22", medId: "m1", time: "08:00", takenAt: "08:03" }]), null);
  assert.equal(validateState([], [{ date: "2026-12-22", medId: "m1", time: "08:00", takenAt: null }]), null);
  assert.match(validateState([], [{ date: "2026-12-22", medId: "m1", time: "08:00", takenAt: "25:00" }]), /takenAt/);
});
scenario("dedupe pruning keeps yesterday + refill keys, drops older", () => {
  const kept = pruneDedupeKeys(
    {
      "2026-12-11|m1|08:00": "t",
      "missed|2026-12-12|m1|21:30": "t",
      "esc|2026-12-13|m1|08:00": "t",
      "refill|m1": "t",
    },
    "2026-12-12",
  );
  assert.deepEqual(Object.keys(kept).sort(), [
    "esc|2026-12-13|m1|08:00",
    "missed|2026-12-12|m1|21:30",
    "refill|m1",
  ]);
});

// ---------- message text ----------
scenario("zh missed message uses stored person + med names", () => {
  const a = plan();
  const msg = missedMessage({ person: "妈妈", alerts: a, locale: "zh" });
  assert.equal(msg.title, "漏服提醒");
  assert.equal(msg.body, "妈妈 08:00 的降压药还没吃");
});
scenario("en missed/escalation/refill messages, with and without person", () => {
  const a = plan({ meds: [med({ name: "Amlodipine" })] });
  assert.equal(
    missedMessage({ person: "Margaret", alerts: a, locale: "en" }).body,
    "Margaret hasn't taken the 08:00 Amlodipine yet.",
  );
  const esc = plan({ meds: [med({ name: "Amlodipine" })], nowMinutes: 11 * 60 });
  assert.equal(missedMessage({ person: "", alerts: esc, locale: "en" }).title, "Still not taken");
  const r = planRefillAlerts([med({ name: "Amlodipine", stock: 5 })], new Set(), S()).alerts;
  assert.equal(
    refillMessage({ person: "Margaret", alerts: r, locale: "en" }).body,
    "Margaret's Amlodipine is running low — 5 left.",
  );
  assert.equal(
    refillMessage({ person: "妈妈", alerts: planRefillAlerts([med({ stock: 5 })], new Set(), S()).alerts, locale: "zh" }).body,
    "妈妈的降压药快吃完了，只剩 5 片",
  );
});
scenario("bundled multi-dose message lists every dose", () => {
  const meds = [med(), med({ id: "m2", name: "二甲双胍", times: ["07:30"] })];
  const a = plan({ meds, nowMinutes: 9 * 60 });
  const msg = missedMessage({ person: "妈妈", alerts: a, locale: "zh" });
  assert.match(msg.body, /2 次药还没吃/);
  assert.match(msg.body, /07:30 二甲双胍/);
  assert.match(msg.body, /08:00 降压药/);
});

// ---------- skip this dose / pause a medicine ----------
scenario("skipped dose never alerts family, not even as escalation", () => {
  const events = [{ medId: "m1", date: "2026-12-13", time: "08:00", taken: false, skipped: true, skipReason: "unwell" }];
  assert.equal(plan({ events, nowMinutes: 9 * 60 }).length, 0);
  assert.equal(plan({ events, nowMinutes: 15 * 60 }).length, 0, "no escalation for a recorded skip");
});
scenario("paused medicine never alerts; day after resume it alerts again", () => {
  const paused = [med({ pausedFrom: "2026-12-12", pausedUntil: "2026-12-13" })];
  assert.equal(plan({ meds: paused, nowMinutes: 12 * 60 }).length, 0, "paused today: silent");
  const resumed = [med({ pausedFrom: "2026-12-10", pausedUntil: "2026-12-12" })];
  assert.equal(plan({ meds: resumed }).length, 1, "pause ended yesterday: normal alerting");
  const notYet = [med({ pausedFrom: "2026-12-14", pausedUntil: "2026-12-16" })];
  assert.equal(plan({ meds: notYet }).length, 1, "future pause does not silence today");
});
scenario("dose paused yesterday does not catch up as a morning escalation", () => {
  const meds = [med({ times: ["21:30"], pausedFrom: "2026-12-11", pausedUntil: "2026-12-12" })];
  assert.equal(plan({ meds, nowMinutes: 7 * 60 }).length, 0);
  assert.equal(plan({ meds: [med({ times: ["21:30"] })], nowMinutes: 7 * 60 }).length, 1, "control: unpaused catches up");
});
scenario("isPaused boundaries + date/reason normalisation", () => {
  const m = med({ pausedFrom: "2026-12-24", pausedUntil: "2026-12-27" });
  assert.equal(isPaused(m, "2026-12-23"), false);
  assert.equal(isPaused(m, "2026-12-24"), true);
  assert.equal(isPaused(m, "2026-12-27"), true, "until day included");
  assert.equal(isPaused(m, "2026-12-28"), false, "auto-resume, stale fields ignored");
  assert.equal(isPaused(med({ pausedUntil: "2026-12-27" }), "2026-12-25"), true);
  assert.equal(isPaused(med({ pausedUntil: "2027-02-30" }), "2026-12-25"), false, "impossible date never pauses");
  assert.equal(normalizeDateKey("2026-12-25"), "2026-12-25");
  assert.equal(normalizeDateKey("25/12/2026"), null);
  assert.equal(normalizeSkipReason("doctor"), "doctor");
  assert.equal(normalizeSkipReason("forgot"), null);
  assert.equal(normalizeSkipReason(null), null);
});
scenario("patient push reminder: due window, taken/skipped/paused/dedupe excluded", () => {
  const base = { meds: [med()], events: [], date: "2026-12-13", nowMinutes: 8 * 60, lastSent: {} };
  assert.equal(planDoseReminders(base).length, 1, "at dose minute");
  assert.equal(planDoseReminders({ ...base, nowMinutes: 8 * 60 + 2 }).length, 1, "+2 min still due");
  assert.equal(planDoseReminders({ ...base, nowMinutes: 8 * 60 + 3 }).length, 0, "+3 min too late");
  assert.equal(planDoseReminders({ ...base, nowMinutes: 7 * 60 + 59 }).length, 0, "not before");
  const ev = (over) => [{ medId: "m1", date: "2026-12-13", time: "08:00", ...over }];
  assert.equal(planDoseReminders({ ...base, events: ev({ taken: true }) }).length, 0, "taken");
  assert.equal(planDoseReminders({ ...base, events: ev({ taken: false, skipped: true, skipReason: "out" }) }).length, 0, "skipped");
  assert.equal(planDoseReminders({ ...base, meds: [med({ pausedFrom: "2026-12-13", pausedUntil: "2026-12-15" })] }).length, 0, "paused");
  assert.equal(planDoseReminders({ ...base, lastSent: { "2026-12-13|m1|08:00": "t" } }).length, 0, "deduped");
  assert.equal(planDoseReminders({ ...base, meds: [med({ pausedFrom: "2026-12-10", pausedUntil: "2026-12-12" })] }).length, 1, "resumed yesterday: reminds");
});
scenario("validateState: pause window + skip reason contract, old clients still pass", () => {
  assert.equal(validateState([med({ pausedFrom: "2026-12-24", pausedUntil: "2026-12-27" })], []), null);
  assert.equal(validateState([med({ pausedFrom: null, pausedUntil: null })], []), null);
  assert.match(validateState([med({ pausedUntil: "next week" })], []), /pausedUntil/);
  assert.match(validateState([med({ pausedFrom: "2027-02-30" })], []), /pausedFrom/);
  assert.match(validateState([med({ pausedFrom: "2026-12-27", pausedUntil: "2026-12-24" })], []), /pausedFrom/);
  const ev = (over) => [{ date: "2026-12-25", medId: "m1", time: "08:00", ...over }];
  assert.equal(validateState([], ev({ taken: false, skipped: true, skipReason: "unwell" })), null);
  assert.equal(validateState([], ev({ taken: true })), null, "old event without skip fields");
  assert.equal(validateState([], ev({ taken: false })), null, "plain untaken event");
  assert.match(validateState([], ev({ taken: false, skipped: true })), /skipReason/, "skip needs a reason");
  assert.match(validateState([], ev({ taken: false, skipped: true, skipReason: "forgot" })), /skipReason/);
  assert.match(validateState([], ev({ skipReason: "whatever" })), /skipReason/, "free-text reason rejected");
  assert.match(validateState([], ev({ skipped: "yes", skipReason: "out" })), /skipped/);
});

// ---------- snooze + ingredient ----------
scenario("snoozed dose: family clock runs from snoozed time, capped at dose+60", () => {
  const ev = (until) => [{ medId: "m1", date: "2026-12-13", time: "08:00", taken: false, snoozedUntil: until }];
  assert.equal(plan({ events: ev("08:10"), nowMinutes: 9 * 60 }).length, 0,
    "09:00 is only 50 min past the snoozed time: no family alert yet");
  assert.equal(plan({ events: ev("08:10"), nowMinutes: 9 * 60 + 10 }).length, 1,
    "grace expires 60 min after the snoozed time");
  assert.equal(plan({ events: ev("23:59"), nowMinutes: 9 * 60 + 59 }).length, 0,
    "forged far-future snooze is capped: still silent at dose+119");
  assert.equal(plan({ events: ev("23:59"), nowMinutes: 10 * 60 }).length, 1,
    "cap dose+60 + grace 60: alert fires, snooze cannot bury a dose");
  assert.equal(effectiveDueMinutes("08:00", "07:00"), 480, "snooze before dose is ignored");
  assert.equal(effectiveDueMinutes("08:00", "garbage"), 480);
  assert.equal(effectiveDueMinutes("08:00", "08:10"), 490);
});
scenario("patient push reminder moves to the snoozed time with its own dedupe key", () => {
  const base = { meds: [med()], date: "2026-12-13", lastSent: {} };
  const ev = [{ medId: "m1", date: "2026-12-13", time: "08:00", taken: false, snoozedUntil: "08:10" }];
  assert.equal(planDoseReminders({ ...base, events: ev, nowMinutes: 8 * 60 }).length, 0,
    "no push at the original time once snoozed");
  const due = planDoseReminders({ ...base, events: ev, nowMinutes: 8 * 60 + 10 });
  assert.equal(due.length, 1, "push again at the snoozed time");
  assert.equal(due[0].key, "2026-12-13|m1|08:00|snooze08:10");
  assert.equal(planDoseReminders({ ...base, events: ev, nowMinutes: 8 * 60 + 10,
    lastSent: { "2026-12-13|m1|08:00": "t" } }).length, 1,
    "original reminder already sent does not block the snoozed one");
  assert.equal(planDoseReminders({ ...base, events: ev, nowMinutes: 8 * 60 + 10,
    lastSent: { "2026-12-13|m1|08:00|snooze08:10": "t" } }).length, 0, "snoozed reminder deduped");
});
scenario("validateState: snooze + ingredient contract, old clients still pass", () => {
  const ev = (over) => [{ date: "2026-12-28", medId: "m1", time: "08:00", ...over }];
  assert.equal(validateState([med({ ingredient: "amlodipine" })], ev({ taken: false, snoozedUntil: "08:10" })), null);
  assert.equal(validateState([med()], ev({ taken: false, snoozedUntil: null })), null);
  assert.match(validateState([], ev({ taken: false, snoozedUntil: "soon" })), /snoozedUntil/);
  assert.match(validateState([], ev({ taken: true, snoozedUntil: "08:10" })), /snoozed/);
  assert.match(validateState([], ev({ taken: false, skipped: true, skipReason: "out", snoozedUntil: "08:10" })), /snoozed/);
  assert.match(validateState([med({ ingredient: 42 })], []), /ingredient/);
  assert.match(validateState([med({ ingredient: "x".repeat(61) })], []), /ingredient/);
});

scenario("validateChanges: change-log contract, old clients still pass", () => {
  assert.equal(validateChanges(undefined), null, "older client omits changes: preserved server-side");
  assert.equal(validateChanges([]), null);
  assert.equal(validateChanges([
    { date: "2026-12-31", time: "09:05", kind: "changed", name: "二甲双胍",
      details: [{ field: "dose", from: "1片 · 250毫克", to: "1片 · 500毫克" }] },
    { date: "2026-12-31", kind: "paused", name: "X", until: "2027-01-03" },
  ]), null);
  assert.match(validateChanges("nope"), /changes/);
  assert.match(validateChanges(Array.from({ length: 21 }, () =>
    ({ date: "2026-12-31", kind: "added", name: "X" }))), /at most 20/);
  assert.match(validateChanges([{ date: "2026-02-30", kind: "added", name: "X" }]), /known kind/);
  assert.match(validateChanges([{ date: "2026-12-31", kind: "teleported", name: "X" }]), /known kind/);
  assert.match(validateChanges([{ date: "2026-12-31", kind: "added", name: "" }]), /known kind/);
  assert.match(validateChanges([{ date: "2026-12-31", kind: "added", name: "X", time: "25:99" }]), /time/);
  assert.match(validateChanges([{ date: "2026-12-31", kind: "paused", name: "X", until: "soon" }]), /until/);
  assert.match(validateChanges([{ date: "2026-12-31", kind: "changed", name: "X",
    details: [{ field: "stock", from: "1", to: "2" }] }]), /detail/);
  assert.match(validateChanges([{ date: "2026-12-31", kind: "changed", name: "X",
    details: [{ field: "dose", from: "x".repeat(81), to: "y" }] }]), /detail/);
});

console.log(`\nAll ${passed} MediDay backend scenarios passed (missed-dose, escalation, quiet hours, dedupe, refill crossing, skip/pause, snooze, ingredient, change log, settings, messages).`);
