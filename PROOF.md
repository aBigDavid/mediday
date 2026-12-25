# Amplify skill — proof log

Hackathon requires proof the Amplify skill was installed in the AWS Agent
Toolkit and used. Captured 2026-12-13 (account 992382577991, us-east-2):

- [x] Terminal log: `aws agent-toolkit add-skill --skill-name aws-amplify`
      → "Installed aws-amplify (v3)" (proof-skill-install.log in workspace)
- [x] `aws amplifygen3 deploy` (preview)
      → https://preview-v4yk--mediday.amplify.app
- [x] `aws amplifygen3 deploy -e production`
      → https://mediday.amplify.app (answers 200)
- [x] Gen 3 backend added via the skill's workflow (`local backend add`,
      migrations in `migrations/`, managed Postgres, RLS) and deployed to
      both preview and production environments
- [x] Node adapter (`@aws-amplifygen3/adapter-nodejs`, `--route /api
      --static-dir dist`) configured per the skill's framework-adapter docs
- [x] Mention in Builder Center article + README

AWS CLI 2.43.7; sign-in via `aws login --remote` approved by account owner.

## v3 deploy (2026-12-13)

- [x] `aws amplifygen3 deploy` (preview) → deployment `8jdlf68ro4`,
      https://preview-v4yk--mediday.amplify.app answers 200;
      "Migrations applied (1 applied, 1 skipped)" —
      `20261213101500_v3_family_alerts` (push_subs role/locale) applied.
- [x] `aws amplifygen3 deploy -e production` → deployment `xharotwt0q`,
      https://mediday.amplify.app answers 200, same migration applied;
      production `index.html`/`app.js` byte-identical to the local `dist/`
      build; `/api/health` → `{"ok":true,"db":true}` on both environments.
- [x] Live API checks on preview and production (throwaway test household,
      cleaned up after): settings PUT/GET round-trip, family push subscribe
      (`role:"family"`, locale zh), server-computed `lowStock`, cron endpoint
      rejects unauthenticated calls (401); the per-minute Lambda dispatch log
      shows the v3 response shape and pruned the fake test endpoint at the
      exact missed-dose tick. Details in TEST-RESULTS.md.
- No new AWS resources; same scheduler/Lambda, ~$0 additional cost.

## 2026-12-16 optimisation round (deploy pending owner re-login)

- Family-link QR code (sync panel, share dialog, printed fridge chart),
  hand-written encoder in `app.js`; six rendered codes decoded back to
  exact text with zxing-cpp (family URL, plain URL, UTF-8, 150/213 bytes).
- Accessibility measured in `npm test` (6 colour pairs ≥4.5:1, 20–24px
  base type, 4px focus outline). `npm test` and `npm run test:backend`
  (33/33) green locally; production still serves the 2026-12-13 v3 build
  (200, `/api/health` → `{"ok":true,"db":true}`, checked 2026-12-16).
- [x] Pushed to GitHub aBigDavid/mediday (commit cd868cd, 2026-12-16).
- [ ] Deploy this round: AWS CLI session expired (`aws sts` → "Your
  session has expired"); needs the account owner to re-run `aws login`,
  then `aws amplifygen3 deploy -e production` and live verification.
- Note: the per-minute EventBridge → Lambda → `/api/cron/dispatch` call
  keeps the production backend active, so the Basic plan's 7-day idle
  pause does not apply to the judged URL.

## 2026-12-19 optimisation round (deploy still pending owner re-login)

- Competitor scan of Builder Center (about 56 most-recently-modified
  projects, back to ~2026-12-15): 10 new Social Good entries since
  2026-12-16 (Plainlab, Melton Quest, Yojana Saathi, ScribeSync, Kidora,
  WasteConnect, Chalkback, RotiBank, LearnBeyond, Cocuyo); still no
  second elderly-medication entry. Detail in competitors.md.
- Borrowed and shipped locally: medicine expiry warnings (30-day window,
  expiry day usable, "ask a pharmacist" wording; dose list, cabinet,
  printed chart, family banner; server state validator accepts/rejects
  the field), 44px minimum tap targets measured in `npm test` (buttons
  55px), and an offline banner stating ticks are saved on-device and
  sync on reconnect.
- `npm test` and `npm run test:backend` (33/33) green locally, including
  new expiry boundary tests. Production still serves the 2026-12-13 v3
  build: https://mediday.amplify.app answers 200 and `/api/health`
  returns `{"ok":true,"db":true}` (checked 2026-12-19). The 12-16 QR
  round and this round both await the account owner re-running
  `aws login` before `aws amplifygen3 deploy -e production`.

## 2026-12-19 production deploy (rounds of 12-16 + 12-19 live)
- [x] Owner re-login, then `aws amplifygen3 deploy --env production
      --region us-east-2` → deployment `9kynoid4dn`, succeeded 21s,
      backend READY, no new migrations.
- [x] Live verified: https://mediday.amplify.app 200,
      /api/health 200 {"ok":true,"db":true}, served app.js contains
      expiry-reminder strings (30-day warning).

## 2026-12-22 optimisation round (deploy pending owner re-login)

- Competitor scan of Builder Center (60 most-recently-modified projects,
  covering modification activity ~2026-12-17 to 12-22; gallery search is
  unreliable, so the scan is list-based): no other elderly medication /
  pill-management entry in the scanned set. Closest new neighbours:
  RecallCheck (medicine recall barcode check, modified 12-20),
  MistakeDNA (repeat-mistake pattern analysis, 12-21), Plainlab updated
  12-21. Detail in competitors.md.
- Borrowed and built locally: double-dose safety checks — taken-at clock
  time on every tick (dose card, family live view via sync events,
  snapshot link; server validates the HH:MM field), an early-dose guard
  (ticking >90 minutes early asks once in large type; voice check-off is
  its own confirmation), a duplicate-medicine warning when adding, and
  miss-pattern insight in the weekly report (same medicine / time of
  day / weekday, >=3 misses and >=60% in one cluster).
- `npm test` (incl. new safety-check boundary tests; i18n 283 keys en+zh)
  and `npm run test:backend` (33/33) green locally; local HTTP smoke
  served the new build. Production still serves the 2026-12-19 build:
  https://mediday.amplify.app answers 200 and its app.js contains the
  expiry strings, **but `/api/health` returned `{"ok":true,"db":false}`
  on three checks on 2026-12-22** (it returned db:true on 12-19), so the
  production database connection is currently failing and family live
  sync / push may be affected. AWS CLI session has expired again
  (`aws sts` -> session expired), so investigating the database and
  deploying this round both need the account owner to re-run `aws login`,
  then `aws amplifygen3 deploy --env production --region us-east-2` and
  live verification (health db:true, new safety strings in served app.js).

## 2026-12-25 optimisation round (local only; production deploy pending 2027-01-01)

- Competitor scan of Builder Center (latest 60 cards, covering roughly
  2026-12-21 to 12-25, card-text based, relative dates approximate):
  still no second elderly medication entry. Relevant new neighbours:
  Doorway Rehearsal / Access Rehearsal (failure rehearsal, clear
  go/no-go), Bol (big-button communication board, family co-configure),
  EchoPay (family help is not takeover), Plainly (plain words,
  on-device), School Notice Changes (only report what changed),
  ColdChain Zero (alert + closed loop). Plainlab updated ~12-23,
  Countable ~12-24. Detail in competitors.md.
- Borrowed and built locally: "skip this dose with a reason" + "pause a
  medicine for a few days" as one autonomy feature (Bol's big buttons,
  EchoPay's autonomy boundary, rehearsal-style go/no-go clarity).
  Skip: large secondary button on today's dose card, four big-button
  reasons (doctor/unwell/out/other); skipped state with reason on the
  card, family live view and snapshot link; undo; no stock decrement;
  voice/push/family alerts stop for that dose; weekly report counts
  skips separately (excluded from missed list, adherence denominator
  and miss pattern). Pause: `pausedFrom`/`pausedUntil` window set from
  the med edit dialog (default +3 days); excluded from today's doses,
  next-dose, voice, push and missed alerts; "Paused until <date> —
  resumes automatically" banner/cabinet/chart line with one-tap
  resume; auto-expires after `pausedUntil` (stale fields ignored);
  paused-window days excluded from the weekly report. Sync: skipped
  travels as a `taken:false, skipped:true, skipReason` event through
  state sync, snapshot link and the checkoff endpoint; server
  `validateState` accepts only known reason codes and real
  YYYY-MM-DD pause dates (from <= until); old clients/events without
  the new fields still work. Demo history now includes one skipped
  dose (Vitamin D, feeling unwell). Copy never gives medical advice:
  "If you're unsure, ask your doctor or pharmacist."
- `npm test` green (incl. new skip/pause section: reason validation,
  pause boundaries day-before/from/until/day-after, report exclusion,
  miss-pattern immunity, sync round-trip; i18n 311 keys en+zh) and
  `npm run test:backend` **39/39** (33 previous + 6 skip/pause
  scenarios: no family alert/escalation, no morning catch-up, patient
  push planner exclusions, state validation). Local HTTP smoke in
  `npm test` served the new build.
- **Production deploy pending 2027-01-01**: the production database
  free quota for this month is exhausted and the backend is paused
  (health `db:false`, live site still serves the previous build).
  Owner decision: wait for the 2027-01-01 automatic quota reset, no
  paid upgrade. This round (and the 2026-12-22 round) deploy after
  the reset; the Builder Center post is not touched until then.
