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
  The link is also a **QR code** (sync panel, share dialog, and printed on
  the fridge chart): family scans it with the phone camera, no typing.
  The QR encoder is written from the spec in `app.js` (byte mode, level M,
  versions 1–10), so it works offline and the link never leaves the device
  to be turned into a picture.
- **Missed-dose family alerts**: family can opt in from the live view; if a
  dose is still untaken after a configurable grace period (default 60 min)
  they get one push in their language, one escalation 2 hours later, quiet
  hours 22:00–07:00 by default, deduplicated per dose. **Stock/refill**:
  check-off decrements pill count, low stock warns in large type, and
  crossing the refill threshold sends family a single "time to refill" push
  (re-armed after restock). **Expiry warnings**: record the date printed
  on the bottle and MediDay warns in large type 30 days before it expires
  and again once it has — on today's list, in the cabinet, on the printed
  fridge chart, and in the family view — always with "ask a pharmacist",
  never "safe to take".
- **Voice reminders**: at the dose minute MediDay speaks "Time to take X"
  (English or Chinese), repeating after 5 and 10 minutes until ticked off or
  dismissed; saying "I took it" / “吃了” can tick off the next due dose where
  the browser supports speech recognition. Speech needs the app open and one
  initial tap (browser autoplay rules) — push covers the closed-app case.
- **Full Chinese UI**: every string, date and reminder in zh-CN or English
  (device language on first visit, one-tap toggle; user-typed medicine names
  are never translated).
- **Dose-time reminders**: installable PWA, works offline (a clear banner
  says so, and ticks are saved on-device and sync when the connection
  returns), Web Push
  notifications that stay until dismissed and open straight to the tick button.
- **Add by photo**: photograph a pharmacy label; Amazon Rekognition OCR plus a
  directions parser prefills name, dose and times for the user to confirm in
  large print. The photo is processed once and never stored. A built-in sample
  label lets judges try it in one tap.
- **Weekly adherence report**: percentage, per-day and per-medicine bars,
  missed doses, pattern insight ("every miss was in the evening"), printable
  one page for family or doctor — plus the printable fridge chart.
- **Double-dose safety checks**: every tick records the clock time it
  happened ("taken at 8:03 ✓", also in the family view), so "did I
  already take it?" has a time for an answer. Ticking a dose more than
  90 minutes early asks once, in large type, before it counts — and
  adding a medicine that is already on the list warns once, because a
  duplicated entry is how a double dose happens. The same guard covers
  the **main ingredient** copied from the bottle (optional field): two
  brands can hide the same ingredient, so if the new ingredient — or
  the new name — already appears on the list under another bottle,
  MediDay warns once before saving. MediDay never guesses what is
  inside a medicine; the ingredient is what the person copied from
  the label. All checks warn and let the person decide; they never
  block and never give medical advice.
  The weekly report also names the miss pattern when there is one
  (same medicine, same time of day, or same weekday — at least 3 misses
  and 60% in one cluster), instead of only reporting a percentage.
- **Skip a dose, pause a medicine — autonomy, recorded honestly**: every
  dose card has a large "Skip this one" button with big-button reasons
  (doctor told me to skip / feeling unwell / out of pills / other). A
  skipped dose shows as skipped with its reason — on the card, in the
  family live view and the snapshot link — never as missed: voice and
  push reminders stop for it, family missed-dose alerts never fire for
  it, stock is untouched, undo is one tap, and the weekly report counts
  skips separately, excluded from the adherence denominator and from
  the miss pattern. A medicine can also be **paused for a few days**
  (pick the last paused day, default +3): it leaves today's list, the
  next-dose banner, voice, push and family alerts, shows a clear
  "Paused until <date> — resumes automatically" line in the cabinet,
  the family view and the fridge chart with one-tap resume, and comes
  back by itself the day after. Paused days are excluded from the
  weekly report. Both flows say "if you're unsure, ask your doctor or
  pharmacist" — MediDay records the person's decision, it never
  advises skipping or pausing. The demo includes one recorded skip.
- **"Remind me in 10 minutes"**: a due dose that cannot be taken this
  second can be snoozed from its card (or from the voice banner's
  "Remind me later"). The reminder really comes back — voice repeats,
  the push reminder and the family overdue clock all run from the
  snoozed time, and family sees "remind again at 8:10" instead of a
  worrying overdue dose. Snoozing is capped at 60 minutes after the
  dose time (enforced on the client and again on the server), so it
  can delay a reminder but never quietly bury a dose.
- **What changed, in plain words + a pharmacy list**: every addition,
  edit, pause, resume and removal is written into a change log with the
  old and new values ("Dose: 1 tablet · 250 mg → 1 tablet · 500 mg",
  with date and time), shown to the person and in the family live and
  snapshot views — so family can check a change was the doctor's, not
  a mis-tap. Nothing changes silently; pill stock is deliberately not
  logged (it moves with every tick), and the log keeps the newest 20.
  The low-stock/expiry banner also gains **Copy pharmacy list**: one
  tap copies a plain list (out of stock first, then expired, running
  low with days left, expiring soon — dose and ingredient included)
  to send to family or take to the pharmacy. It never says how much
  to buy; expiry lines always say "ask the pharmacist".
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
logic: **43/43 automated scenarios pass** (`npm run test:backend` — grace,
escalation, quiet hours, dedupe, refill crossings, skip/pause never
alerting or reminding, snooze moving the reminder and the family
clock with its dose+60 cap, zh/en messages).
Accessibility is measured from the stylesheet in `npm test`: all six text
colour pairs pass WCAG contrast ≥4.5:1 (body text 13.94:1, secondary
6.61:1, white on the teal button 5.47:1), base type is 20px (24px in
large-text mode) before any setting, the keyboard focus outline is 4px,
the next-dose tick button is at least 3.6rem tall, every button is at
least 2.75rem (55px) tall, and the smallest tap target anywhere is
2.2rem (44px). Safety-check logic is unit-tested at the boundaries too (early-dose
guard at exactly 90 minutes, duplicate-name normalisation incl. Chinese,
miss-pattern thresholds, taken-at validation on client and server).
Expiry logic is unit-tested at the boundaries (30-day
warning window, expiry day itself still usable, impossible dates
rejected) in both `npm test` and the backend state validator.
Skip/pause logic is unit-tested the same way: reason-code validation on
client and server, pause-window boundaries (day before / first day /
last day / auto-resume day), report exclusion of skips and paused days,
miss-pattern immunity to skips, and sync round-trips (a skipped event
is never read back as taken). Snooze and the duplicate-ingredient
guard are unit-tested at the boundaries too (snooze target at the cap
minute, not-yet-due and midnight cases; ingredient clash in both
directions, editing itself never clashes, a different-language
spelling is not guessed at). The change log and pharmacy list are unit-tested too (diff of dose/
times/note/expiry, stock never logged, log capped at 20, bad entries
sanitised away, pharmacy urgency order out → expired → low → expiring,
en/zh list text). The family-link QR
matrix is pinned by a known-answer test after decoding six rendered codes
(family URL, plain URL, Chinese text, 150- and 213-byte payloads) back to
their exact text with zxing-cpp. Method and honest limitations in
[TEST-RESULTS.md](TEST-RESULTS.md).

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
  The per-minute scheduler also keeps the production backend active, so it
  never hits the Basic plan's 7-day idle pause.

Built and deployed with the AWS Amplify skill (v3) from the Agent Toolkit for
AWS (`aws agent-toolkit add-skill --skill-name aws-amplify`); proof in
[PROOF.md](PROOF.md).

## Run locally

```bash
npm start              # static site at http://localhost:8788
npm test               # share-link, i18n parity, stock, voice, settings, HTTP smoke
npm run test:backend   # 43 missed-dose/refill/skip/pause/snooze/change-log scenarios (pure logic)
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
