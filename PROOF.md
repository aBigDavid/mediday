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

## 2026-12-28 optimisation round (local only; production deploy pending 2027-01-01)

- Competitor scan of Builder Center (latest 90 cards; #60 was modified
  2026-12-26 and #90 published/modified 2026-12-24, so the window
  covers 2026-12-25 onwards under newest-first ordering; key projects
  opened to verify dates): **PillsRead** (published/modified
  2026-12-25) is the first second medication-related entry — photo
  medicine reader, duplicate-salt guard, family cabinet, expiry
  warnings, nearby open pharmacy finder. It is not a large-print
  elderly dose reminder, so MediDay's positioning is still not
  directly copied, but duplicate-ingredient protection is now a
  visible bar. Also new: Stand Relieved (2026-12-28, care rota with
  confirmed handover), Hang Up (scam-call rehearsal), Warm Route
  Seoul, LeftOut, On Paper, Still Cold, Subtitle Life. Known updates:
  ScribeSync modified 2026-12-27, Bol and Access Rehearsal 2026-12-25.
  Detail in competitors.md.
- Borrowed and built locally: (1) **duplicate-ingredient guard**
  (PillsRead's duplicate-salt idea, honest version): optional
  main-ingredient field copied from the bottle; saving warns once if
  the new ingredient or name already appears on the list as another
  medicine's ingredient or name (both directions, normalised incl.
  Chinese; editing itself never clashes; a different-language
  spelling is not guessed at). Ingredient shows on the dose card and
  cabinet when it differs from the name; server `validateState`
  accepts only a short string. MediDay never infers ingredients.
  (2) **"Remind me in 10 minutes" snooze** (own shortboard: the voice
  banner's "Remind me later" used to silence the dose for good):
  snooze from the dose card or the voice banner; voice repeats reset
  and speak again at the snoozed time, the patient push moves to the
  snoozed time with its own dedupe key, the family overdue clock and
  missed-dose grace run from the snoozed time, family/snapshot views
  show "remind again at HH:MM", one tap cancels. Capped at dose+60
  minutes on the client (`snoozeTarget`) and re-capped on the server
  (`effectiveDueMinutes`), so a snooze — even a forged one — cannot
  bury a dose. Sync: snoozed travels as a `taken:false,
  snoozedUntil` event through state sync, snapshot link and the
  checkoff endpoint; taken/skipped win over snooze everywhere.
- `npm test` green (incl. new snooze section: target/cap/midnight
  boundaries, sanitize, sync round-trip; ingredient clash both
  directions; i18n 322 keys en+zh) and `npm run test:backend`
  **42/42** (39 previous + 3 snooze/ingredient scenarios: family
  clock from snoozed time with cap, push moves with its own dedupe
  key, state validation). Local HTTP smoke in `npm test` served the
  new build (incl. `f-ingredient`).
- **Production deploy pending 2027-01-01** (unchanged): database free
  quota exhausted, backend paused, live site 200 on the previous
  build, health `db:false`. The 12-22, 12-25 and this round deploy
  together after the reset; Builder Center post untouched until then.
- GitHub push of this round (9 files: app.js, index.html,
  server/alerts.mjs, server/index.mjs, test.mjs, test-backend.mjs,
  README.md, ARTICLE.md, PROOF.md) was attempted three times on
  2026-12-28 via the GitHub connector snapshot push; each attempt was
  interrupted by a service restart and the remote head was verified
  unchanged (02eacd6) after each attempt — nothing was pushed, no
  partial commit. Retry the same snapshot push next round (remote
  head still equals the last sync record, so no divergence).

## 2026-12-31 optimisation round (local only; production deploy pending 2027-01-01)

- Competitor scan: Builder Center gallery, newest 120 cards (back to
  ~2026-12-26, so covering everything since the 12-28 round; detail
  pages checked for the relevant ones, dates are relative-time
  conversions). New/updated relevant: **MedThread** (~12-28/29,
  social-good: caregiver medication timeline, AI extraction +
  deterministic schedule/conflict logic, old-vs-new regimen diff,
  caregiver confirm/reject, print/.ics, explicitly "not a reminder"),
  **MedEcho** (~12-30 update: original label one tap away),
  **Discharge Companion** (~12-30 update: discharge letters in plain
  English, abbreviation expansion), **RecallCheck** (~12-30 update),
  Tactile Proof, "Haan beta, kar li", ER Match, AccessTwin Home.
  PillsRead/Plainlab/Kavach/Melton Quest/Lichtpuntje/Sooner did not
  appear in the newest 120 — no update since ~12-26 in that window.
  Still no second large-print elderly medication-reminder app in the
  scanned range; closest are MedThread/MedEcho/Discharge Companion,
  none of which is a reminder for the older person themselves.
  Detail in competitors.md.
- Borrowed and built locally: (1) **plain-words change log** (from
  MedThread's regimen diff + caregiver check): every addition, edit,
  pause, resume and removal is recorded with old → new values
  (name/dose/times/note/ingredient/expiry), date and time, newest 20,
  shown on the person's page and in the family live + snapshot views,
  so family can check a change was the doctor's, not a mis-tap. Stock
  is deliberately not logged. Sync: `changes` rides in state sync
  (server `validateChanges` contract; older clients omitting it keep
  the stored log, like settings) and in the snapshot link. Demo seed
  shows two entries. (2) **Copy pharmacy list** (PillsRead's pharmacy
  direction + MedThread's export idea): the low-stock/expiry banner
  gains one button copying a plain list — out of stock first, then
  expired, running low with days left, expiring soon, dose and
  ingredient included — for family or the pharmacy counter. It never
  says how much to buy; expiry lines say "ask the pharmacist".
- `npm test` green (incl. new change-log/pharmacy section: diff
  boundaries, stock never logged, cap 20, sanitize drops bad
  kinds/dates/fields, pharmacy urgency order, en/zh list text, demo
  entries; i18n 333 keys en+zh) and `npm run test:backend` **43/43**
  (42 previous + validateChanges contract). Local HTTP smoke in
  `npm test` served the new build (incl. `changes-list`,
  `btn-pharmacy`).
- **Production deploy pending 2027-01-01** (unchanged): live site 200
  on the previous build, `/api/health` checked 2026-12-31 still
  `db:false`. The 12-22, 12-25, 12-28 and this round deploy together
  after the reset; Builder Center post untouched until then.
- GitHub push retried this round, covering the unpushed 12-28 round
  plus this round (remote head verified unchanged at 02eacd6 before
  pushing, matching the sync record — no divergence).
