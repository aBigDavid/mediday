# MediDay infrastructure outside Amplify

Verified read-only via AWS CLI on 2026-12-13 (account 992382577991,
us-east-2). Nothing here needs changing for v3: all alert logic lives in
the API server (`server/index.mjs` + `server/alerts.mjs`), which this
trigger already calls every minute.

## Push dispatch trigger

- **EventBridge Scheduler** schedule `mediday-push-dispatch`:
  `rate(1 minute)`, timezone UTC, flexible time window OFF, state ENABLED,
  target the Lambda below.
- **Lambda** `mediday-cron-dispatch`: runtime `nodejs22.x`, handler
  `index.handler`, 128 MB, 30 s timeout, execution role
  `mediday-cron-lambda`. Environment variables (names only; values are
  secrets and must never be committed): `CRON_SECRET`, `TARGET_URL`.
- **Code**: `cron-lambda/index.mjs` in this folder — retrieved from the
  deployed function on 2026-12-13. It POSTs to
  `https://mediday.amplify.app/api/cron/dispatch` with header
  `x-cron-secret: $CRON_SECRET`. The server checks the secret in constant
  time and does all the work: patient dose-time reminders, family
  missed-dose/escalation alerts, and refill alerts.

## Cost

Scheduler + 1 Lambda invocation/minute + Web Push are all inside AWS free
tiers at MediDay's scale (~$0/month; $1 budget alert is set). The dispatch
endpoint caps work per tick (subscriber scan limit, one bundled missed-dose
push and one bundled refill push per family subscriber).

## If the Lambda ever needs redeploying

```bash
cd infra/cron-lambda && zip -j /tmp/mediday-cron.zip index.mjs
aws lambda update-function-code --region us-east-2 \
  --function-name mediday-cron-dispatch \
  --zip-file fileb:///tmp/mediday-cron.zip
```

Do not put `CRON_SECRET` in the zip, the repo, or the frontend. It must
match the `CRON_SECRET` secret variable configured on the Amplify app.
