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
