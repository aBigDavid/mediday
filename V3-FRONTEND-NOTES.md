# MediDay v3 frontend notes

Frontend worker, 2026-12-13. NOT deployed (coordinator deploys after merge).
`server/` and `migrations/` untouched. Backend contract: `V3-BACKEND-NOTES.md`.

## What was implemented

### 1. Voice announcement reminders (`speechSynthesis`)
- At the dose minute MediDay speaks “该吃X了，剂量” / “Time to take X, dose”
  (matching UI language, `zh-CN`/`en-US` voice picked when available, rate
  0.92) and shows a large-type banner with **我吃了 ✓ / I took it**,
  稍后再提醒 (dismiss — stops repeats), and 静音 (mute).
- Repeat pattern: speak at due time, repeat after **5 and 10 minutes**
  (3 total), stop immediately when the dose is ticked off. A page opened
  late still announces once if within 1 hour of the dose; after that, no
  nagging (overdue flag + push + family missed-dose alert carry it).
  Announcement counts persist per day in `mediday.announced.v1`, so a
  reload doesn't restart the nagging.
- Opt-in honestly: first visit shows an enable prompt (“Browsers need one
  tap from you before any sound is allowed”); enabling speaks a test
  phrase. Mute/voice toggle + “Hear a test” live in the new
  **语音与无障碍 / Voice & accessibility** panel; the choice persists in
  `mediday.prefs.v1`.
- **Limits**: browsers block speech until a user gesture, so after each
  reload the first tap/keypress “unlocks” voice (status line says so).
  Speech only happens while MediDay is open in the foreground — when the
  app is closed, Web Push is the reminder. Voice quality depends on the
  device's installed voices; unsupported browsers get the banner +
  notifications and an honest status message.

### 2. Stock / refill UI
- Add/edit form: optional 剩余药量 (pills left) + 剩多少时提醒我 threshold
  (default 7). Blank = untracked, exactly per contract
  (`stock` null/absent, `refillAt` default 7).
- Check-off decrements by 1 (floor 0); undo restores **exactly** what was
  taken (tracked per dose in `state.stockDeltas`, so undoing a check-off
  made at 0 stock can't invent a pill).
- Dose card, next-dose card, cabinet and printed chart show “剩 3 片 ·
  大约还能吃 3 天 / 3 left · about 3 days left”; low stock gets a red
  ⚠ 快补药了 pill plus a large-type banner. In the family view the banner
  switches wording (“请帮忙在吃完之前补上药”) and honours the
  server-computed `lowStock` flag from `GET /api/state`.
- `stock`/`refillAt` ride inside `meds` in every payload that already
  carried medicines: `PUT /api/state`, snapshot share link, family view.
  `sanitizeMeds` preserves them (plus `lowStock`, `addedAt`); new meds get
  `addedAt` ISO so the backend doesn't alert for pre-existing dose times.
- Demo seed: Atorvastatin/阿托伐他汀 starts at 3 left so the refill
  warning is visible immediately; other demo meds carry healthy counts,
  eye drops untracked.

### 3. Chinese UI (full zh-CN)
- Every user-visible string goes through `t()` (dictionary in `app.js`,
  ~270 keys, en/zh key parity enforced by test). Static HTML uses
  `data-i18n` / `data-i18n-html` / `data-i18n-aria` / `data-i18n-ph`;
  dynamic strings (report verdicts, toasts, confirms, photo flow,
  reminders, share dialog, print titles…) all use `t()`. A test audits
  that every `t("…")` and `data-i18n` key exists in both dictionaries,
  and a manual grep confirms no leftover hardcoded English outside the
  en dictionary/demo branch/internal errors.
- Toggle in the top bar + accessibility panel, persisted. First visit:
  `navigator.language` starting with `zh` → 中文, otherwise English
  (judges see English by default). Dates/times localise too
  （上午8:00 / 晚上9:30, zh weekday/month names, 周一–周日 chart).
- Demo seed localises: 王奶奶 + 氨氯地平/二甲双胍/维生素D/阿托伐他汀/眼药水
  with Chinese dose/note labels. Switching language re-seeds only the
  untouched demo; user-edited data is never translated or reset.
  Medicine names the user typed are never translated.

### 4. Accessibility
- **Voice check-off**: 🎙 button (accessibility panel) uses
  `SpeechRecognition`/`webkitSpeechRecognition` where supported; saying
  “吃了”/“吃过了” or “done”/“I took it” ticks off the next due dose and
  confirms on screen (and aloud if voice is on). Unsupported browsers:
  button hidden, honest note, big tap target remains.
- **High contrast** toggle (top bar + panel): black-on-white palette,
  thicker borders, 5px focus ring. Persisted.
- **Three text sizes** (20/24/28px root): top-bar cycle button + A/A+/A++
  segmented control. This also fixes a v2 bug — `--base` was set on
  `body`, which never changed `rem` sizing, so “Bigger text” did nothing;
  v3 sets the root font-size directly. Old `mediday.bigtext` pref migrates.
- ARIA/focus audit: skip link, localised nav/aria-labels, `aria-pressed`
  on all toggles (check-off, presets, swatches, text size, contrast,
  language, voice), `role="alert"` on voice/stock banners, live regions
  for status/toast/next-dose, labelled stock inputs with hint,
  `:focus-visible` outlines everywhere, reduced-motion respected.

### 5. Judge experience
- Hero: one-line promise (“Never miss a dose — big print you can read, a
  voice that reminds you, and family who can see you're okay” /
  “不再漏吃药——大字看得清、语音提醒你、家人看得见你安好”) + 3 feature
  chips (family live ticks / voice reminder / add by photo), each chip
  jumping to the real feature.
- **▶ Take the 1-minute tour**: 5-step overlay (schedule → check-off →
  family view → photo scan → report) with target highlighting,
  Back/Next/Skip, Esc to exit, step counter, works on demo data.

### 6. Backend integration (per V3-BACKEND-NOTES.md)
- **Family missed-dose alerts**: live family view gains a
  “🔔 开启漏服提醒 / Alert me if a dose is missed” panel →
  permission → `GET /api/push/vapid` → `pushManager.subscribe` →
  `POST /api/push/subscribe {code: <family code>, subscription, timezone,
  role: "family", locale: LANG}`. Turn-off calls
  `POST /api/push/unsubscribe {code, endpoint}` then
  `subscription.unsubscribe()`. Guard: if the owner previews their own
  family link (`syncCode === liveCode`) the button is hidden with an
  explanation, because subscribing would flip their patient subscription
  to `role:"family"` (same endpoint).
- **Patient subscribe** now also sends `role:"patient"` + `locale`;
  patient unsubscribe also posts to `/api/push/unsubscribe`.
- **Alert settings** (elder side, large-type): missed-alerts on/off,
  refill-alerts on/off, grace minutes (30/60/120/180 + any server value),
  escalation (off/60/120/240), quiet hours on/off + from/until times.
  Loaded from `GET /api/state` `settings`, saved via `PUT /api/settings`
  with the **full** object (changed field + everything read back) so
  other fields never reset; `locale` follows the UI language. Panel
  prompts to turn on family sync first when there's no pairing code.
  `PUT /api/state` omits `settings`, preserving stored settings.
- **Family low-stock**: renders server `lowStock` flag (see §2).

## Verification
- `node --check app.js` clean.
- `npm test` green — harness fixed (injects `normalizeStock`/
  `refillThreshold`/`I18N`/`translate` into extracted functions) and
  extended: i18n parity + key audit (264 keys), stock helpers/sanitize,
  localised demo with exactly one low-stock med, voice phrase/command/
  announcement repeat pattern, settings normalisation, family-alerts /
  settings / voice API wiring needles, share-link stock round-trip.
- `npm run test:backend` untouched, 33/33.
- DOM-stub smoke (Node, no browser on this VM): EN demo greeting +
  low-stock banner + stock −1/restore + voice announce/stop-on-check;
  ZH first visit （王奶奶， 中文警告） + toggle re-localisation; family view
  renders server `lowStock` and subscribe sends
  `{code, role:"family", locale, subscription, timezone}`; settings load
  from `GET /api/state` (incl. non-preset grace 45) and `PUT
  /api/settings` full-object save preserving escalation/quiet hours.
- `node build.mjs` succeeds; local serve + curl of `/`, `/app.js`,
  `/styles.css`, `/sw.js` (cache bumped to `mediday-shell-v3`).

## Known limits / for the coordinator
- No real-browser test available on this VM (no Chromium); speech,
  recognition and push were verified via stubs + pure-function tests.
  Worth one live pass on a phone: voice enable → dose-time speech,
  family subscribe → missed-dose push (backend deploy checklist).
- Voice announcements need the page open + one gesture per visit
  (autoplay policy) — by design, documented in UI copy.
- SpeechRecognition is Chrome/Edge/Safari-only in practice; elsewhere
  the button hides gracefully.
- Settings panel writes on every change (no Save button — elderly-first);
  a failed save shows a retry hint and the next change re-sends the full
  object.
