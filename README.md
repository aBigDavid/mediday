# MediDay — medicines, made clear

**AWS Amplify Your Ideas hackathon entry · Category: Social good**
**Live: https://mediday.amplify.app**

MediDay is a medication companion designed for older adults who manage several
medicines a day — and for the family members who worry about whether today's
doses were taken. No account, no password, nothing to install.

## What it does

- **Today's medicines in very large print**, grouped by Morning / Midday /
  Evening / Bedtime, with a "next dose" banner, a progress ring, and one big
  "I took it" button per dose (with undo).
- **Live family view**: one tap creates a six-character pairing code and a
  link; family opens it to a read-only view that updates every few seconds —
  "3 taken, 1 still to come" — with no signup on either side. The original
  snapshot link (data in the URL fragment, never sent to a server) still works.
- **Missed-dose family alerts**: family can opt in from the live view; if a
  dose is still untaken after a configurable grace period (default 60 min)
  they get one push in their language, one escalation 2 hours later, quiet
  hours 22:00–07:00 by default, deduplicated per dose. **Stock/refill**:
  check-off decrements pill count, low stock warns in large type, and
  crossing the refill threshold sends family a single "time to refill" push
  (re-armed after restock).
- **Voice reminders**: at the dose minute MediDay speaks "Time to take X"
  (English or Chinese), repeating after 5 and 10 minutes until ticked off or
  dismissed; saying "I took it" / “吃了” can tick off the next due dose where
  the browser supports speech recognition. Speech needs the app open and one
  initial tap (browser autoplay rules) — push covers the closed-app case.
- **Full Chinese UI**: every string, date and reminder in zh-CN or English
  (device language on first visit, one-tap toggle; user-typed medicine names
  are never translated).
- **Dose-time reminders**: installable PWA, works offline, Web Push
  notifications that stay until dismissed and open straight to the tick button.
- **Add by photo**: photograph a pharmacy label; Amazon Rekognition OCR plus a
  directions parser prefills name, dose and times for the user to confirm in
  large print. The photo is processed once and never stored. A built-in sample
  label lets judges try it in one tap.
- **Weekly adherence report**: percentage, per-day and per-medicine bars,
  missed doses, pattern insight ("every miss was in the evening"), printable
  one page for family or doctor — plus the printable fridge chart.
- **Demo built in**: "Margaret" (王奶奶 in Chinese), five medicines and a week
  of history, so the whole product is explorable in ten seconds, plus a
  1-minute guided tour. Three text sizes, high contrast, keyboard and
  screen-reader support throughout.

## Measured, not claimed

Self-test on 20 generated pharmacy labels (20 drugs, varied frequencies,
layouts, rotation): after fixing the three parser bugs the test exposed,
**20/20 parsed perfectly** (name, dose, times), median recognition latency
**1.45s**. Family sync: a check-off is visible in the family view in about a
second (median round-trip **0.96s**, 10 rounds). Missed-dose/refill alert
logic: **33/33 automated scenarios pass** (`npm run test:backend` — grace,
escalation, quiet hours, dedupe, refill crossings, zh/en messages). Method
and honest limitations in [TEST-RESULTS.md](TEST-RESULTS.md).

## Architecture (AWS Amplify Gen 3)

- Vanilla HTML/CSS/JS frontend (no framework, no trackers), PWA service worker.
- Amplify Gen 3 Node adapter serves the static site plus `/api` server routes
  (`server/index.mjs`, `server/alerts.mjs`, `server/recognize.mjs`).
- Amplify Gen 3 managed Postgres backend (`migrations/`): households, push
  subscriptions (patient/family role + locale), recognition rate-limit log.
  Row-level security on, no public policies — only the server, after checking
  the pairing code, reads a row.
- Amazon Rekognition `DetectText` for label OCR (rate-limited, ~$0.001/photo).
- EventBridge Scheduler (1 minute) → Lambda → `/api/cron/dispatch` sends due
  Web Push reminders to the patient and missed-dose/refill alerts to family
  subscribers (VAPID), deduplicated per dose, pruning dead endpoints.
- Least-privilege IAM roles per environment; secrets in Amplify secret vars.
- Running cost at this scale: **~$0/month** (free tiers; $1 budget alert set).

Built and deployed with the AWS Amplify skill (v3) from the Agent Toolkit for
AWS (`aws agent-toolkit add-skill --skill-name aws-amplify`); proof in
[PROOF.md](PROOF.md).

## Run locally

```bash
npm start              # static site at http://localhost:8788
npm test               # share-link, i18n parity, stock, voice, settings, HTTP smoke
npm run test:backend   # 33 missed-dose/refill alert scenarios (pure logic)
```

## Deploy

```bash
aws login
aws amplifygen3 deploy                  # preview
aws amplifygen3 deploy -e production    # production
```

## Disclaimer

MediDay is a reminder aid, not medical advice. Always follow your doctor's
and pharmacist's instructions. Recognition results must be checked before
saving.

## License

MIT — see [LICENSE](LICENSE).
