# MediDay — medicines, made clear

My grandparents are 83 and 84. They are healthy, they ride the subway on
their own, and they still cook, shop and argue like people half their age.
But like many older adults, they manage several medicines a day, and the
hardest part is not the medicine itself. It is the small daily uncertainty:
Did I already take the morning pill? Which one goes with food? Was that
the white tablet or the small pink one? Their children worry from a
distance, and a phone call every morning — "Did you take your pills?" —
quickly becomes nagging for everyone.

## The idea

MediDay is my answer: a medication companion designed first for older eyes
and older hands, and only second for the family members who check in. No
account, no password, nothing to install — a web page that works on the
phone or tablet already sitting on the kitchen table, and can be added to
the home screen as an app.

## Designed for older eyes and hands

Most reminder apps assume young users: small text, accounts, passwords,
notifications that are easy to swipe away and impossible to find again.
MediDay takes the opposite approach. Today's medicines are shown in very
large print, grouped the way people actually think about their day —
Morning, Midday, Evening, Bedtime. A clear "next dose" banner answers the
only question that matters at a glance, and a progress ring shows how much
of the day is done. Each dose has one big "I took it" button, with undo for
mistaps. Three text sizes, a high-contrast mode, full keyboard support and
screen-reader labels keep it usable as eyesight changes. A built-in demo
("Margaret", five medicines and a week of history) lets anyone explore
instantly without typing a real prescription, and a one-minute guided tour
walks a first-time visitor through the whole product.

Because a notification is easy to miss, MediDay also speaks. At the dose
minute it announces, in large type and out loud, "Time to take Amlodipine,
1 tablet" — and repeats after 5 and 10 minutes until the dose is ticked
off or dismissed. Where the browser supports it, the reply can be spoken
too: saying "I took it" ticks off the next due dose. Browsers require one
tap before any sound is allowed, and speech only happens while MediDay is
open, so the app says so honestly and push notifications cover the times
when it is closed.

The whole interface is available in Chinese as well as English — every
string, date and reminder, with a demo that becomes 王奶奶 and her
氨氯地平 — because the grandparents who inspired MediDay should be able to
read it themselves. The language follows the device on first visit and can
be switched with one tap; medicine names the user typed are never
translated.

## The family sees it live — without nagging

One tap turns on family sync and shows a six-character pairing code and a
link. A daughter or son opens the link and sees a read-only live view:
today's doses ticked off as they happen, updated every few seconds, with a
plain "3 taken, 1 still to come" summary. No signup on either side — the
code is the key. The older snapshot link still works too: it encodes the
list inside the URL fragment, which browsers never send to a server.

Reminders close the loop. MediDay installs as a PWA and, with permission,
sends a clear dose-time notification — "Time for Lisinopril, 1 tablet" —
that stays on screen until dismissed and opens straight to the big tick
button. It works offline once installed.

And if a dose is still not ticked an hour later, the family hears about it
— once, not as a stream of nags. A family member who opens the live link
can turn on missed-dose alerts: if the morning pill is still untaken after
a configurable grace period (60 minutes by default), they get one push —
"Mum hasn't taken the 08:00 Amlodipine yet" — in their own language, with
one escalation two hours later if it is still untaken, and quiet hours
(22:00–07:00 by default) so nobody is woken for a bedtime dose that can
wait until morning. MediDay also counts pills: ticking a dose decrements
the stock, the card warns "3 left · about 3 days left" in large type, and
when stock crosses the refill threshold the family gets a single "time to
refill" push — re-armed only after a restock, so it never repeats daily.
The alert logic is covered by 43 automated scenarios (grace timing,
escalation, quiet-hours wrap-around, deduplication, refill crossings,
skipped and paused doses never alerting, Chinese and English message
text), all passing.

## Adding a medicine by photographing the label

Typing drug names is exactly what older hands should not have to do.
"Add by photo" opens the camera; the label is read once (Amazon
Rekognition OCR plus a parser tuned for pharmacy directions) and the form
is prefilled — name, dose, times — for the user to check in large print
before saving. The photo is never stored. We tested this properly: 20
generated pharmacy labels (20 drugs, once/twice/three-times-daily, bedtime,
with-meals, eye drops, rotated and two-column layouts) — after fixing the
three parser bugs the test exposed, all 20 parsed perfectly, name, dose
and times, at a median 1.45 seconds per label. Real-world photos will be
messier, which is why every result is confirmed by a human before it is
saved. Judges can try it in one tap with the built-in sample label.

## Proof it is working: the weekly report

Good intentions are not measurable; adherence is. MediDay keeps a history
of every tick and shows a weekly report: overall percentage, per-day and
per-medicine bars, the missed doses, and pattern insight ("Every miss was
in the evening — a bedtime reminder may fix it"). It prints on one page
for the family or the doctor. The printable fridge chart remains a
first-class output too, because paper is still the most reliable interface
in many older households.

## How it is built

The frontend is dependency-free vanilla HTML, CSS and JavaScript — fast,
accessible, no trackers. Behind it, AWS Amplify Gen 3 provides the managed
Postgres backend (households, push subscriptions with a patient/family
role and language, rate-limit log; row-level security on, no public
policies — only the server, checking the pairing code, can read a
household), the Node API (sync, check-off, alert settings, label
recognition, Web Push dispatch), and hosting. An EventBridge Scheduler
invokes a small Lambda every minute; the server then sends due dose
reminders to the patient and missed-dose or refill alerts to family
subscribers, deduplicated per dose so each person is alerted exactly once.
The app was configured and deployed with the AWS Amplify skill (v3) from the Agent
Toolkit for AWS, installed via `aws agent-toolkit add-skill --skill-name
aws-amplify`; install and deployment logs are kept as proof. Measured sync
latency: a check-off is visible to the family view in about a second
(median round-trip 0.96s over 10 rounds).

Privacy is deliberate: no account, no advertising, no analytics. The list
lives on the user's device first; sync stores only what the family view
needs, behind an unguessable pairing code; label photos are processed once
and discarded.

One small addition came from watching how families actually share links:
typing a URL from a fridge door is nobody's idea of easy. The family link
is now also a QR code — in the sync panel, in the share dialog, and printed
on the weekly fridge chart itself — so a son or daughter points the phone
camera and lands straight on the live view. The QR encoder is written from
the specification inside the page (byte mode, error-correction level M,
versions 1–10), which keeps the app dependency-free and offline-capable,
and means the private family link never leaves the device to be turned
into a picture. I verified it the honest way: rendered six codes — the
family URL, a plain URL, Chinese text, and 150- and 213-byte payloads at
the capacity limit — and decoded every one back to its exact text with
zxing-cpp; the family-link matrix is now pinned in the test suite.
Accessibility numbers are measured the same way, straight from the
stylesheet: every text colour pair passes WCAG contrast of at least
4.5:1 (body text 13.94:1), base type starts at 20px and reaches 24px in
large-text mode, the keyboard focus outline is 4px, every button is at
least 55px tall and the smallest tap target anywhere is 44px.

Watching other entries in this hackathon also sharpened two things.
Medicines expire, and older adults are the people most likely to be
handed a bottle that has quietly gone out of date: MediDay now records
the expiry date printed on the bottle and warns in large type 30 days
ahead and again once it has passed — on today's list, in the cabinet,
on the printed fridge chart and in the family view — always saying
"ask a pharmacist", never "safe to take". And when the connection
drops, a plain banner says MediDay still works offline and that ticks
are saved on the device and will sync when the connection returns,
instead of leaving someone wondering whether their tap counted.

The most dangerous moment in a medicine routine is not forgetting — it
is taking a dose twice because nobody can remember whether the first
one happened. So every tick in MediDay now records the clock time:
"taken at 8:03 ✓", on the dose card and in the family view, turning
"did I already take it?" into a question with a time for an answer.
Ticking a dose more than 90 minutes early asks once, in large type —
"this is not due until 9:30pm; check you have not already taken it" —
before it counts, and adding a medicine that is already on the list
warns once, because a duplicated entry is exactly how a double dose
happens. Both checks only warn; the person always decides. The weekly
report learned the same lesson: when misses cluster — the same
medicine, the same time of day, the same weekday — it names the pattern
instead of only reporting a percentage, because a pattern is something
a family can actually fix.

The newest addition is about autonomy. Real life does not always follow
the chart: a doctor says stop for a few days, a stomach is upset, the
bottle is empty. In most apps that dose just becomes a "miss", the
reminders keep nagging, and the family gets a worrying alert about a
decision that was made on purpose. MediDay now lets the person say so:
a large "Skip this one" button on every dose card, with big-button
reasons — doctor told me to skip, feeling unwell, out of pills, other.
The dose then shows as skipped with its reason, to the person and to
family; reminders and missed-dose alerts stop for it, the pill count
is untouched, undo is one tap, and the weekly report counts skips
separately instead of punishing the percentage or inventing a miss
pattern out of deliberate choices. A whole medicine can be paused for
a few days the same way — it leaves today's list and every reminder
channel, shows "Paused until Sunday — resumes automatically" with a
one-tap resume, and comes back by itself. Family help should never
become takeover: the person decides, MediDay records it clearly, and
the wording always points back to the doctor or pharmacist when
there is any doubt. The demo shows it too — Margaret's week includes
one dose skipped on purpose, recorded with its reason.

Two smaller guards came from watching neighbouring entries and from
real kitchens. First, the same ingredient under two brands: a person
can copy the main ingredient from the bottle into an optional field,
and if that ingredient — or the new medicine's name — already sits on
the list inside another bottle, MediDay warns once before saving,
because that is exactly how a double dose happens with two different
boxes. MediDay never guesses what is inside a medicine; it only
compares what was copied from the labels, and the person always
decides. Second, "remind me in 10 minutes": hands full, mid-meal,
visitors at the door — a due dose can be snoozed, and the reminder
genuinely comes back. Voice, push and the family overdue clock all
run from the snoozed time, family sees "remind again at 8:10" instead
of a worrying overdue dose, and snoozing is capped at an hour after
the dose time, on the device and again on the server, so a snooze can
delay a reminder but never quietly bury a dose.

The latest round answers a quieter family question: "the list changed —
was that the doctor, or a mis-tap?" Every addition, edit, pause, resume
and removal is now written into a plain-words change log with the old
and new values and the date and time — "Dose: 1 tablet · 250 mg →
1 tablet · 500 mg" — visible to the person and in the family live and
snapshot views. Nothing changes silently; pill stock is deliberately
not logged, because it moves with every tick and would bury the real
changes. The same round turns the low-stock and expiry warnings into
one copyable pharmacy list — out of stock first, then expired, running
low with the days left, expiring soon — to send to family or take to
the pharmacy. It never says how much to buy, and expiry lines always
say "ask the pharmacist".

## What it costs to run

About $0 a month at this scale: Amplify Basic/free tier hosting and
backend, Lambda and Scheduler inside their free tiers, and label
recognition at roughly $0.001 per photo, rate-limited per user. A $1
budget alert guards the account. That matters for a social-good tool: it
can stay online for the people who rely on it without anyone watching a
meter.

MediDay is a reminder aid, not medical advice, and it says so in the app.
Spoken reminders, missed-dose family alerts and a full Chinese interface —
the three things my grandparents actually needed — are now live. Next
steps stay gentle and consent-based: a "call family" shortcut after a
missed dose, and learning each household's routine so reminders arrive at
the moment they help most.

Try it here: https://mediday.amplify.app

Category: Social good (#social-good)

Code: https://github.com/aBigDavid/mediday

Demo video: https://www.youtube.com/watch?v=3FqvCF7jSic
