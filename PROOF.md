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
