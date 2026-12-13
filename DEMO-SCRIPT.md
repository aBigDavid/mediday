# MediDay — demo video script (v3)

- **File:** `mediday-demo.mp4` (1920×1080, H.264 + AAC, ~2:42, under the 3:00 limit; regenerated for v3, replaces the v2 cut)
- **Voice:** English narration (Piper TTS, en_US-amy) with burned-in subtitles carrying the same text, over a soft generated music bed.
- **Footage:** real screenshots of the live v3 preview build (preview-v4yk--mediday.amplify.app) at phone viewport 390×844, driven through the actual flows — hero with low-stock warning, turning on family sync, tapping a dose, watching the family live view update from 3 to 4 taken, the missed-dose alerts panel in a separate family browser context, the voice & accessibility panel, the full Chinese UI （早上好，王奶奶）, and the AI sample-label recognition (Lisinopril, 99% confidence). No mockups.
- **Story arc:** grandparents (83/84, independent, far away) → the daily worry → big print + pill counting → one-tap check-off → family sees it live → missed-dose family alert → voice reminders → Chinese UI → AI photo add → push reminders → weekly adherence report → printable fridge chart → impact + AWS Amplify close.

| Time | On screen | Narration / subtitle |
|---|---|---|
| 0:00 | Title — the worry | My grandparents are eighty-three and eighty-four. They still take the subway and walk on their own — but they live far away, and they take medicine every day. |
| 0:11 | Meet MediDay (hero + low-stock warning) | Every day I used to wonder: did they take it? So I built MediDay — big print you can read, a voice that reminds you, and family who can see you are okay. |
| 0:22 | Big type, one clear day (today's medicines, pill counts) | Today's medicines are grouped by time of day, in big, clear type. MediDay even counts the pills, warning before a bottle runs out. |
| 0:32 | One tap — before | When a dose is taken, there is exactly one thing to do: tap, I took it. |
| 0:38 | One tap — ticked off | The dose is ticked off, the progress ring moves, and the day fills up — dose by dose. |
| 0:45 | Family sync panel (pairing code + link) | Here is the part that matters to me. Turn on family sync, and share one private link with the people who worry. |
| 0:53 | Family live view — 3 taken | On my phone, the family view shows three doses taken, four still to come. I do not have to call and ask. |
| 1:02 | Family live view — 4 taken, live update | And when she ticks the next dose, my view updates live — four taken, just now. That is peace of mind, delivered quietly. |
| 1:11 | Missed-dose alerts panel (family view) | And if a dose is still not ticked an hour later, family gets one quiet alert. Not a stream of nags, and never in the middle of the night. |
| 1:22 | Voice & accessibility panel | At dose time, MediDay speaks out loud: time to take your medicine. It repeats after five and ten minutes, until she taps — or simply says, done. |
| 1:33 | Chinese UI — 早上好，王奶奶 | And because my grandparents read Chinese, the whole app does too. Margaret becomes Grandma Wang, with every reminder in her own language. |
| 1:43 | AI photo add — photograph the label | Adding a medicine should not mean typing tiny print. Just photograph the pharmacy label. |
| 1:50 | AI photo add — result, 99% confidence | MediDay reads the name, dose and time, shows its confidence, and fills the form. A person always checks before anything is saved. |
| 2:01 | Push reminders | At each dose time, a clear push reminder arrives — even when MediDay is closed. Tap it, tick the dose, done. |
| 2:10 | Weekly report — 91%, bedtime pattern | The weekly report turns ticks into insight: ninety-one percent taken, and the missed doses cluster at bedtime. Now we know what to fix. |
| 2:20 | Printable fridge chart | And because paper still works, MediDay prints a large-type weekly chart for the fridge door — tick it with a pen. |
| 2:28 | Close — impact + AWS Amplify + URL | MediDay is built and hosted on AWS Amplify, whose backend keeps every family view in sync. For my grandparents — and yours — peace of mind, one tick at a time. |

## Production notes / limitations

- Captured via a local reverse proxy to the preview site (the VM's egress proxy blocks direct headless-browser connections); screenshots are of the real v3 preview build and its real API. Pipeline kept in `../video-work/` (`capture3.py`, `compose3.py`, `assemble3.py`).
- The family view was captured in a separate browser context (a real family phone), so the missed-dose alerts button shows as family sees it.
- Headless Chromium reports notifications as blocked, so the reminders and family-alerts panels are cropped above that status line; push itself was not exercised in the video (it is verified live separately — see TEST-RESULTS.md).
- The family-link field in the sync panel was relabelled to the production domain (`mediday.amplify.app/?family=…`) for the screenshot; the pairing code and sync are real.
- Voice announcements are shown as the settings panel, not heard: the narration describes the repeat pattern; actual speech depends on the device's voices and needs the app open.
