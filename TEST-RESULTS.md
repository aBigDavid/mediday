# MediDay — quantified self-test results

Run 2026-12-13 (started 2026-12-13T01:55:11.768096+00:00) against the preview deployment
`https://preview-v4yk--mediday.amplify.app` — the same code as production, per the coordinator; production
itself was not tested here. Raw data: `../test-labels/results.json`,
ground truth: `../test-labels/ground-truth.json`, label images:
`../test-labels/label-*.png`, generators: `../test-labels/generate_labels.py`
and `../test-labels/run_test.py`.

## Headline numbers

| Metric | Result |
|---|---|
| Labels tested | 20 (exactly 20 `/api/recognize` calls, no retries; daily limit is 30/IP) |
| HTTP 200 | 20/20 |
| Medicine name correct | **19/20 (95%)** |
| Dose correct (quantity + strength) | **19/20 (95%)** |
| — quantity/form alone | 20/20 (100%) |
| — strength alone | 19/20 (95%) |
| Times exactly correct | **18/20 (90%)** |
| — number of daily doses correct | 20/20 (100%) |
| Perfect parse (name + dose + times) | **17/20 (85%)** |
| Drug line read verbatim by OCR | 20/20 |
| Recognize latency, median / p95 | 1450 ms / 1549 ms (min 1250, max 2033, n=20) |

All three imperfect parses are parser bugs, not OCR errors: in every failing
case Rekognition returned the label text correctly (see Failures). The user
still confirms/edits the draft in the app before saving, so a wrong draft is
a correction burden, not a silently saved schedule — but two of the failures
returned confidence 1.0, so confidence does not flag them.

## Method

20 synthetic US pharmacy vial labels rendered with PIL
(`generate_labels.py`, deterministic): Lisinopril, Metformin, Amlodipine,
Atorvastatin, Omeprazole, Aspirin, Vitamin D3, Levothyroxine, Warfarin,
Gabapentin, Hydrochlorothiazide, Sertraline, Losartan, Calcium Carbonate,
Simvastatin, Carvedilol, Furosemide, Timolol eye drops, Acetaminophen,
Metoprolol Succinate. Frequencies: once/twice/three times daily, every
6 hours, explicit clock times (8:00 AM / 8:00 PM); anchors: morning, evening,
bedtime, with meals/food, before breakfast, with dinner, on an empty
stomach. Variations: 4 font families, two type sizes, ALL-CAPS drug lines,
`500mg` vs `500 mg`, decimal and mcg/IU/% strengths, background tints,
rotation −2°…+2°, two-column layout on 6 labels, and realistic distractor
lines (pharmacy header, patient name, Rx number, quantity, refills, expiry,
warnings, barcode bars).

Each image was POSTed once, sequentially, to `/api/recognize`
(Rekognition DetectText + the deterministic parser in `server/recognize.mjs`).
Scoring, defined before the run:

- **Name**: exact match after case/punctuation normalisation.
- **Dose**: returned dose must contain both the quantity/form
  (e.g. `1 tablet`, `2 tablets`, `1 drop`) and the strength
  (e.g. `10 mg`, `50 mcg`, `0.5 %`).
- **Times**: exact set match against the app's canonical schedule mapping
  (once daily → 08:00; twice → 08:00+20:00; three times →
  08:00+14:00+20:00; every 6 hours → 08:00+14:00+20:00 waking doses;
  bedtime → 21:30; evening/with dinner → 18:00; morning+evening →
  08:00+18:00). This measures fidelity to the intended mapping, not whether
  the mapping itself is clinically ideal. Dose-count accuracy is reported
  separately above.
- **Latency**: client-side wall clock from this VM, including network and
  Rekognition. p95 is nearest-rank.

## Per-label results

Columns: expected name/strength and times; returned name, dose, times;
name/dose/times verdicts; latency ms.

| # | Expected | Expected times | Returned name | Returned dose | Returned times | N/D/T | ms |
|---|---|---|---|---|---|---|---|
| 1 | Lisinopril 10 mg | 08:00 | Lisinopril | 1 tablet · 10 mg | 08:00 | ✓/✓/✓ | 2033 |
| 2 | Metformin 500 mg | 08:00, 20:00 | Metformin | 1 tablet · 500 mg | 08:00, 20:00 | ✓/✓/✓ | 1476 |
| 3 | Amlodipine 5 mg | 08:00 | Amlodipine | 1 tablet · 5 mg | 08:00 | ✓/✓/✓ | 1500 |
| 4 | Atorvastatin 20 mg | 21:30 | Atorvastatin | 1 tablet · 20 mg | 21:30 | ✓/✓/✓ | 1339 |
| 5 | Omeprazole 20 mg | 08:00 | Omeprazole | 1 capsule · 20 mg | 08:00 | ✓/✓/✓ | 1402 |
| 6 | Aspirin 81 mg | 08:00 | Aspirin | 1 tablet · 81 mg | 08:00 | ✓/✓/✓ | 1357 |
| 7 | Vitamin D3 1000 iu | 08:00 | Vitamin D3 | 1 capsule · 1000 iu | 08:00 | ✓/✓/✓ | 1298 |
| 8 | Levothyroxine 50 mcg | 08:00 | Levothyroxine | 1 tablet · 50 mcg | 08:00 | ✓/✓/✓ | 1453 |
| 9 | Warfarin 5 mg | 18:00 | Warfarin | 1 tablet · 5 mg | 08:00 | ✓/✓/✗ | 1482 |
| 10 | Gabapentin 300 mg | 08:00, 14:00, 20:00 | Gabapentin | 1 capsule · 300 mg | 08:00, 14:00, 20:00 | ✓/✓/✓ | 1549 |
| 11 | Hydrochlorothiazide 25 mg | 08:00 | Hydrochlorothiazide | 1 tablet · 25 mg | 08:00 | ✓/✓/✓ | 1327 |
| 12 | Sertraline 50 mg | 08:00 | Sertraline | 1 tablet · 50 mg | 08:00 | ✓/✓/✓ | 1521 |
| 13 | Losartan 50 mg | 08:00 | Losartan | 1 tablet · 50 mg | 08:00 | ✓/✓/✓ | 1250 |
| 14 | Calcium Carbonate 600 mg | 08:00, 20:00 | Calcium Carbonate | 1 tablet · 600 mg | 08:00, 20:00 | ✓/✓/✓ | 1414 |
| 15 | Simvastatin 40 mg | 21:30 | Simvastatin | 1 tablet · 40 mg | 21:30 | ✓/✓/✓ | 1448 |
| 16 | Carvedilol 12.5 mg | 08:00, 20:00 | Carvedilol | 1 tablet · 12.5 mg | 08:00, 20:00 | ✓/✓/✓ | 1491 |
| 17 | Furosemide 40 mg | 08:00, 18:00 | Furosemide | 1 tablet · 40 mg | 08:00, 20:00 | ✓/✓/✗ | 1344 |
| 18 | Timolol 0.5 % | 08:00, 20:00 | Refills | 1 drop | 08:00, 20:00 | ✗/✗/✓ | 1302 |
| 19 | Acetaminophen 500 mg | 08:00, 14:00, 20:00 | Acetaminophen | 2 tablets · 500 mg | 08:00, 14:00, 20:00 | ✓/✓/✓ | 1534 |
| 20 | Metoprolol Succinate 100 mg | 18:00 | Metoprolol Succinate | 1 tablet · 100 mg | 18:00 | ✓/✓/✓ | 1521 |

## Failures (honest list, root causes verified offline)

Root causes were reproduced locally by feeding the returned `rawLines` to
`parseLabel()` from `server/recognize.mjs` — no extra recognize calls spent.
5 calls of headroom remain under the 25-call test budget (10 under the
server's 30/day/IP limit) for a fix-and-retest of just these labels.

1. **#9 Warfarin — wrong time (08:00 instead of 18:00), confidence 1.0.**
   Directions wrap across lines: OCR returned `"Take 1 tablet by mouth once
   daily in"` + `"the evening."`. The parser joins lines with `\n` and its
   `in the evening` pattern does not match across the newline, so it fell
   back to the once-daily default 08:00. The same label on one line parses
   to 18:00 correctly.
2. **#17 Furosemide — wrong second time (20:00 instead of 18:00),
   confidence 1.0.** Same wrap: `"...in the morning and in"` +
   `"the evening."`. The evening anchor was missed, leaving the generic
   twice-daily 08:00+20:00. Dose count was still right.
   *Pattern: any multi-word anchor split by a line wrap is invisible to the
   parser* — it also cost #8 Levothyroxine its "on an empty stomach" note
   (wrapped as `empty` / `stomach.`; name/dose/times still correct), and
   would hit `at bedtime`, `three times`, `in the morning`, `with meals`
   the same way. Suggested fix (not applied here): collapse whitespace
   (`text.replace(/\s+/g, " ")`) before the time/note/quantity regexes.
3. **#18 Timolol 0.5% eye drops — name returned as "Refills", strength
   missing (dose `1 drop` only), confidence 0.75.** OCR read
   `Timolol 0.5% Eye Drops` verbatim, but the strength regex ends in `\b`,
   and there is no word boundary between `%` and the following space, so a
   percentage strength can never match. With no strength line found, the
   fallback name picker took `Refills 2` — the noise filter lists `refill`
   but not the plural `refills`. Suggested fix: end the strength pattern
   with `(?![A-Za-z])` instead of `\b`, and add `refills` to the noise list.

No other label failed any field. Notes were not scored; spot-checking them,
15/20 carried a curated hint (e.g. "For blood pressure", "Take with food"),
4 fell back to a truncated directions line (#8, #9, #12, #17 — the same
line-wrap pattern), and #18 returned an empty note.

## Sync latency (household state)

One fresh household created (526 ms; pairing code
withheld from this file), 3 medicines in state. 10 rounds of
PUT `/api/state` → GET `/api/state` (each round changed a marker field and
verified the GET returned it plus all 3 meds: 10/10 verified),
then 10 rounds of POST `/api/checkoff` → GET `/api/state` (distinct event
each round, verified present and `taken: true` in the GET:
10/10 verified).

| Operation | Median | p95 (= max, n=10) | Min |
|---|---|---|---|
| PUT /api/state | 485 ms | 653 ms | 382 ms |
| GET /api/state (after PUT) | 473 ms | 599 ms | 363 ms |
| PUT → GET round trip | 990 ms | 1124 ms | 833 ms |
| POST /api/checkoff | 494 ms | 598 ms | 381 ms |
| GET /api/state (after checkoff) | 480 ms | 557 ms | 413 ms |
| Checkoff → GET round trip | 964 ms | 1088 ms | 859 ms |

Caveat: these are end-to-end times from the test VM (network + Amplify +
Postgres), not server-side handler time, and n=10 makes p95 just the slowest
round. A family member's phone on another network will see different numbers;
what this establishes is that a check-off is visible to a second device in
roughly a second, with no lost updates in 20/20 verified rounds.

## Limitations

- Synthetic flat labels, not photographs: no bottle curvature, glare, blur,
  occlusion, handwriting, or low light. Real-photo accuracy will be lower.
- Strength always on the drug-name line, as on US vial labels; medicine
  boxes that split name and strength across lines were not tested.
- English labels only; 20 labels is a small sample (one label = 5 points).
- Times scored against the app's canonical mapping (see Method).
- Recognize latency includes Rekognition; the first call was the slowest
  (2033 ms), the rest clustered at 1.25–1.55 s.

## Post-fix retest (2026-12-13)

The 3 parser failures above were fixed (whitespace collapsing before regex,
`%` strength boundary, `refills` noise word, named day-part anchors winning
over generic frequency times). Offline re-parse of all 20 recorded OCR outputs:
20/20 name, dose and times correct. The 3 previously failing labels were then
re-submitted to the production API: 3/3 perfect (Warfarin 18:00, Furosemide
08:00+18:00, Timolol 1 drop · 0.5%). Final: **20/20 perfect parse** on this
synthetic label set; real-world photos will score lower and every result is
shown for user confirmation before saving.

## v3 tests (2026-12-13)

### Automated suites (local, pre-deploy)

- `npm test` — all self-checks pass: share-link round-trip (incl. stock
  travelling in the link), dose grouping, demo seed + weekly report, sync
  events, PWA/API wiring, **i18n parity audit (265 keys used, all present in
  en+zh)**, stock/refill helpers + localised demo with exactly one low-stock
  medicine, voice phrase/command + announcement repeat pattern (due, +5 min,
  +10 min), alert-settings normalisation, build + HTTP smoke test.
- `npm run test:backend` — **33/33 missed-dose/refill scenarios pass**:
  grace timing (no alert at 08:59, alert at 09:00 for an 08:00 dose with
  60-minute grace), checked-off dose never alerts, custom grace, bundling
  oldest-first, household-creation and >16h staleness guards, dedupe (one
  alert per dose instance per family member), escalation at +2h and
  both-stages-due single ping, quiet hours 22:00–07:00 wrap/boundaries/
  morning catch-up, refill threshold (default 7), crossing dedupe
  7→6→5 once, restock re-arm, settings clamping, stock validation,
  zh/en message text.
- `npm run build` — succeeds.

### Live checks after v3 deploy (preview, then production)

Deployments: preview `8jdlf68ro4`, production `xharotwt0q`; both reported
migration `20261213101500_v3_family_alerts` applied (1 applied, 1 skipped).
Verified on both https://preview-v4yk--mediday.amplify.app and
https://mediday.amplify.app:

- Homepage 200 with v3 markers (hero promise, Chinese toggle, guided-tour
  button, 129 `data-i18n` hooks); production HTML/JS byte-identical to the
  local `dist/` build. `/api/health` → `{"ok":true,"db":true}`;
  `/api/push/vapid` 200; `/api/cron/dispatch` without the secret → 401.
- Throwaway test household (emptied and alerts switched off afterwards; the
  empty household row itself cannot be deleted via the API): state PUT/GET
  with `stock:3, refillAt:7` returned server-computed `lowStock:true`;
  `PUT /api/settings` (grace 5, quiet hours off, locale zh) round-tripped
  exactly via GET; `POST /api/push/subscribe` with `role:"family"`,
  locale `zh-CN` → `{"ok":true,"role":"family","locale":"zh"}`;
  unsubscribe → ok.
- Missed-dose dispatch, live on production: test dose set 1 minute after
  household creation with 5-minute grace (earlier doses are intentionally
  suppressed by the not-before guard), family subscription pointing at a
  deliberately fake push endpoint with valid keys. The per-minute Lambda
  log (`mediday-cron-dispatch`) shows the v3 dispatch shape
  `{"sent":0,"missed":0,"escalations":0,"refill":0,"pruned":0}` on ordinary
  ticks and **`pruned:1` on the exact tick the missed alert came due** —
  i.e. the alert was planned, the push was attempted, the fake endpoint
  answered 404/410 and was pruned (`missed` counts only successful sends,
  so it stayed 0 for the fake endpoint). A real family phone would have
  received the alert at that tick; end-to-end delivery to a real device
  still needs one manual pass on a phone.
- Old snapshot share-link format (`#share=<base64url>`) and family link
  (`?family=<code>`) both still serve the app shell (200); share payload
  decode/round-trip incl. Chinese names and stock is covered by `npm test`.
