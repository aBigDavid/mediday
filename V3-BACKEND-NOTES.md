# MediDay v3 backend notes (missed-dose family alerts + stock/refill)

Backend worker, 2026-12-13. Production NOT deployed (coordinator deploys
after merge). Frontend files (`app.js`/`index.html`/`styles.css`) untouched.

## Architecture found

- Amplify Gen 3 Node adapter serves static `dist/` + `/api` from
  `server/index.mjs` (plain `node:http`, no framework). Managed Postgres via
  `@aws-amplifygen3/db-js` as `amplify_admin` (RLS bypassed server-side;
  server checks the 6-char pairing code on every request; no anon grants).
- Tables (`migrations/20261213014728_create_mediday_tables.sql`):
  `households(code, state jsonb {meds, events, person}, version, …)`,
  `push_subs(id, code FK, endpoint unique, sub jsonb, tz, last_sent jsonb)`,
  `recognize_log` (OCR rate limit). State is stored verbatim as jsonb, so
  `stock`/`refillAt` already persisted through sync; v3 adds validation,
  a computed `lowStock` flag, settings, and alert dispatch.
- Push trigger (verified read-only via AWS CLI, account 992382577991,
  us-east-2): EventBridge Scheduler `mediday-push-dispatch`
  (`rate(1 minute)`, ENABLED) → Lambda `mediday-cron-dispatch`
  (nodejs22.x, 128 MB, env names `CRON_SECRET`/`TARGET_URL`) → POST
  `/api/cron/dispatch` with `x-cron-secret`. The Lambda is a thin trigger;
  all logic is server-side, so **no Lambda/scheduler change is needed**.
  Its code was retrieved and committed to `infra/cron-lambda/index.mjs`
  (secret comes from env only) with config notes in `infra/README.md`.
- Previously there was no patient/family distinction among push
  subscribers and no stored locale. v3 adds both (below).

## What was implemented

### 1. Missed-dose family alert (`server/alerts.mjs` + cron branch)
- Pure logic in new `server/alerts.mjs` (no DB/AWS imports); I/O stays in
  `server/index.mjs` `cronDispatch`. Patient subscribers keep the exact v2
  dose-time reminder behaviour; `role="family"` subscribers instead get:
  - **Missed alert** when a dose is still unchecked `graceMinutes`
    (default 60) after its time: zh `漏服提醒 / 妈妈 08:00 的降压药还没吃`,
    en `Missed dose / Margaret hasn't taken the 08:00 Amlodipine yet.`
    Multiple doses in one tick bundle into one push, oldest first.
    Push `url` is `/?family=<code>`, `tag` per dose instance.
  - **Escalation** `escalationMinutes` (default 120, 0=off) after the first
    alert if still unchecked (`仍未服药提醒` / `Still not taken`). If both
    stages come due in the same tick (quiet hours/downtime) only one
    escalation ping is sent and both dedupe keys are marked.
  - **Dedupe**: keys `missed|YYYY-MM-DD|medId|time` and
    `esc|YYYY-MM-DD|medId|time` persisted per subscriber in
    `push_subs.last_sent`, marked only after a successful send (transient
    failures retry next minute; 404/410 endpoints pruned as before).
    One alert per dose instance per family member.
  - **Quiet hours**: default 22:00–07:00 subscriber-local, wraps midnight,
    end-exclusive. Suppressed evening doses catch up next morning (single
    escalation ping); early-morning doses alert at 07:00. Doses >16h
    overdue never alert (weekly report covers them; late subscribers get
    no stale spam). Doses at/before household creation never alert.
  - **Locale**: subscriber `locale` → household `settings.locale` → `en`.
  - Settings per household in `state.settings` (jsonb, no migration):
    `{missedAlerts, refillAlerts, graceMinutes 5–720 (60),
    escalationMinutes 0|15–1440 (120), quietHours, quietStart "22:00",
    quietEnd "07:00", locale "zh"|"en"|null}`. Server normalizes/clamps;
    bad input falls back to defaults, never wedges cron.

### 2. Stock sync + refill alert
- `med.stock` (null=untracked) / `med.refillAt` (default 7) persist
  verbatim through `PUT/GET /api/state`; validated on write
  (stock 0–100000 number or null; refillAt 0–1000 or null; strings rejected).
- `GET /api/state` meds gain computed **`lowStock: boolean`** (server-side,
  not stored; stripped if a client sends it back) and the payload gains
  **`settings`** (normalized). Family view can render the flag directly.
- **Refill push** to family subscribers when stock crosses to
  `<= refillAt`: zh `该补药了 / 妈妈的降压药快吃完了，只剩 5 片`,
  en `Time to refill / Margaret's Amlodipine is running low — 5 left.`
  Dedupe per crossing via `refill|medId` key: 7→6→5 alerts once; restock
  above threshold re-arms; next crossing alerts again. Quiet hours delay
  refill pushes to the morning. `settings.refillAlerts=false` disables.
- Stock decrement stays frontend-side per contract (check-off → decrement
  → `PUT /api/state`). Note: `POST /api/checkoff` alone does not change
  stock; the following state sync carries the new count.

### 3. Schema
- New migration `migrations/20261213101500_v3_family_alerts.sql`:
  `push_subs.role text not null default 'patient' check (patient|family)`,
  `push_subs.locale text check (zh|en|null)`, index `(code, role)`.
  Existing subscribers become `patient` (behaviour unchanged). RLS posture
  unchanged (server-only table).
- Rollout safety: if server code deploys before the migration, subscribe
  and cron fall back to v2 behaviour on Postgres 42703 instead of failing,
  so dose reminders never break. Family alerts begin once the migration
  lands and the family member (re-)subscribes with `role:"family"`.

### Cost guardrails
- No new AWS resources; same 1-minute scheduler/Lambda (free tier), Web
  Push is free. Cron scan capped `limit 5000`; at most 2 bundled pushes
  per family subscriber per tick. No credentials in frontend or repo;
  `CRON_SECRET`/VAPID stay in Amplify secret vars + Lambda env.

## Frontend integration contract (for coordinator/frontend worker)

1. **Family subscribe** (new button in family live view, e.g. “提醒我 /
   Alert me if a dose is missed”): same flow as patient reminders
   (Notification permission → `GET /api/push/vapid` → `pushManager.subscribe`)
   but POST with the family code from the URL and `role:"family"`:
   ```json
   POST /api/push/subscribe
   { "code": "<family code from ?family=>",
     "subscription": <PushSubscription.toJSON()>,
     "timezone": Intl.DateTimeFormat().resolvedOptions().timeZone,
     "role": "family",
     "locale": "zh" }        // or "en"; BCP-47 like "zh-CN" also accepted
   → 200 { "ok": true, "role": "family", "locale": "zh" }
   ```
   Re-subscribing the same endpoint updates role/locale (device can switch
   patient↔family). Patient subscribe is unchanged (`role` omitted =
   patient). **Until the frontend sends `role:"family"`, nobody receives
   missed-dose/refill alerts** — backend is ready, UI is the switch.
2. **Unsubscribe** (optional but provided):
   `POST /api/push/unsubscribe {code, endpoint}` → `{ok:true}`.
   Call it alongside `subscription.unsubscribe()` so the row is removed
   immediately instead of waiting for a 410 prune.
3. **Settings UI** (optional): read `settings` from `GET /api/state`;
   write either inside `PUT /api/state` body as `settings:{…}` (omitting
   it preserves stored settings — old clients don't wipe them) or via
   `PUT /api/settings {code, settings:{graceMinutes, quietStart, …}}`
   → `{version, updatedAt, settings}` (normalized echo). Partial objects
   are fine; missing fields take defaults, so send the full object from
   GET with the changed field to avoid resetting others.
4. **Stock**: keep sending `stock`/`refillAt` inside meds on
   `PUT /api/state`; render `lowStock` from `GET /api/state` in the family
   view if wanted. `sanitizeMeds` must preserve `stock`/`refillAt`
   (frontend v3 already does) or family view/sync will drop them.
5. Push payloads: `{title, body, url, tag}` — existing `sw.js` handler
   already displays these and opens `url` (`/?family=<code>` for family
   alerts). No service-worker change required.

## Tests / verification (quantified)

- `node --check` clean: `server/index.mjs`, `server/alerts.mjs`,
  `server/recognize.mjs`, `infra/cron-lambda/index.mjs`, `test-backend.mjs`.
- **New `test-backend.mjs`: 33/33 scenarios pass** (`npm run test:backend`,
  pure functions, no AWS): grace timing, taken/untaken, custom grace,
  bundling, notBefore + 16h staleness guards, dedupe, escalation timing/
  supersede/off, quiet-hours wrap/boundaries/suppress/catch-up/custom/off,
  stock untracked/default-7/custom threshold, refill crossing dedupe
  7→6→5 once, restock re-arm, settings clamping, stock validation,
  dedupe-key pruning, zh/en message text incl. `妈妈 08:00 的降压药还没吃`.
- Local HTTP smoke (no DB): cron without secret → 401; bad code/settings/
  subscribe/unsubscribe payloads → 400 with the documented errors;
  `/api/push/vapid` → 200; unknown route → 404. New routes are wired.
- **Existing `npm test` currently fails in the frontend worker's
  in-progress `app.js`**, not backend code: their `sanitizeMeds` now calls
  `normalizeStock`, which `test.mjs`'s function-extraction harness does not
  inject (`ReferenceError: normalizeStock is not defined`). Backend files
  are not involved; frontend worker/coordinator should update the harness
  (inject `normalizeStock`/`refillThresholdOf` etc.) when merging. Re-run
  `npm test` after merge before deploying.

## Files changed (backend only)

- `server/alerts.mjs` — NEW pure alert/settings/validation logic.
- `server/index.mjs` — settings + `lowStock` in state payload, settings
  preserve/normalize on PUT, `PUT /api/settings`, role/locale subscribe,
  `POST /api/push/unsubscribe`, family branch in cron dispatch, dedupe
  pruning fix (keeps yesterday + refill keys), scan limit, richer cron
  response `{sent, missed, escalations, refill, pruned}`.
- `migrations/20261213101500_v3_family_alerts.sql` — NEW role/locale columns.
- `test-backend.mjs` — NEW 33-scenario suite; `package.json` gains
  `test:backend` script (`npm test` unchanged).
- `infra/cron-lambda/index.mjs` + `infra/README.md` — NEW, retrieved
  deployed Lambda code + scheduler/Lambda config and redeploy command.
- `V3-BACKEND-NOTES.md` — this file.

## Deploy checklist (coordinator)

1. Merge frontend + backend; fix `test.mjs` harness; `npm test` and
   `npm run test:backend` both green.
2. Deploy preview first (`aws amplifygen3 deploy`): confirm the v3
   migration applies (check `push_subs` has `role`/`locale`), then
   production (`-e production`) with Noon's go-ahead as usual.
3. Live check: create household, add med due ~65 min ago (or temporarily
   set `graceMinutes:5` via `PUT /api/settings` and a dose 10 min ago),
   subscribe a second browser as `role:"family"`, wait ≤1 min for the
   missed-dose push; tick the dose off and confirm no escalation;
   set stock to threshold and confirm one refill push, restock + drop
   again for the re-arm. Watch the Lambda log line
   `dispatch 200 {"sent":…,"missed":1,…}`.
4. No Lambda/scheduler/env changes needed. Costs stay ~$0.

## Blockers / open items

- **Frontend switch required**: family-view subscribe button sending
  `role:"family"` (+ locale) — without it, alerts have no recipients.
  Contract above is exact; backend needs no further change for it.
- `npm test` red due to frontend in-progress change (see above) — merge-time fix.
- Migration application mechanism is the Amplify Gen 3 deploy flow
  (same as v2 migration); if preview shows it didn't apply, server still
  runs in v2-fallback mode, but family alerts won't fire until it does.
- Known limits (accepted): a med added today with an already-passed dose
  time can trigger a family alert after grace (mitigated if frontend sets
  `med.addedAt` ISO — backend skips earlier dates); alert timezone is the
  family subscriber's, so dose times are interpreted in their timezone
  (same assumption as v2 patient reminders; fine when family is local).
