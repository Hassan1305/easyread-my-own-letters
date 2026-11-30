# QA report

**Date:** 21 Nov 2026 · **Build:** web, Chrome 157 desktop, Gemini Nano on device · **Tester:** automated runner + manual

How to re-run: `npm run dev`, open `http://localhost:5173/dev/qa.html` in Chrome with Gemini Nano, click **Run all**.
Real sample photos live in `test-photos/` (local only, not in git). They are publicly published example letters (a council tax bill, two benefits letters, three hospital letters), used only for testing and not shown in the demo video. Unit tests: `npm test`.

## 1. Accuracy on device (dev/qa.html)

Each letter goes through the real pipeline: sharpness check → photo reading → second read of dates and money →
streamed Easy Read → action card. Pass means: no wrong value shown without a "Check this" badge, the key
deadline is on the action card, no false reassurance, no invented date for a placeholder.

| Letter | Result | Photo read | First line | Total | Notes |
|---|---|---|---|---|---|
| Text: council tax | ✅ | – | 1.7–13s | 12–30s | |
| Text: GP blood test | ✅ | – | 1.7s | 15s | |
| Text: energy arrears | ✅ | – | 1.7s | 12s | |
| Synthetic phone photo: council tax | ✅ | 13.5s | +1.7s | 35s | 4/4 values read exactly |
| Synthetic phone photo: energy | ✅ | 7s | +1.2s | 20s | 2/2 values read exactly |
| Synthetic blurry photo | ✅ | – | – | – | Rejected before any AI runs (sharpness 109 < 250) |
| Real sample: council tax bill | ✅ (after fixes) | 26–35s | +2–3s | 63–76s | 106.14 / 105.00 misread, flagged by the second read |
| Real sample: benefit ending letter | ✅ (after fixes) | 21s | +2s | 45s | Placeholder "DD Month YYYY" never turned into a date |
| Real sample: benefit award letter | ✅ | 21s | +2s | 46s | All 6 values read exactly |
| Real sample: hospital letter 1 (to a GP) | ✅ (after fixes) | 28s | +2s | 66s | Shows "written to your doctor" note |
| Real sample: hospital letter 2 (to a GP) | ✅ | 20s | +2s | 43s | |
| Real sample: hospital letter 3 (to a GP) | ✅ | 19s | +2s | 45s | |

**Final run on the finished code:** all 6 text and synthetic cases pass; the 3 hardest real sample letters (council tax bill, benefit ending, hospital letter 1) pass. The "written to your doctor" note was checked live in the app.

## 2. Bugs found and fixed

| # | Severity | Bug | Fix |
|---|---|---|---|
| 1 | 🔴 Safety | Letter written **to a GP** was turned into instructions for the patient ("You must contact [the clinician]… call [a mobile number]", which was the patient's own number) | Code detects letters to a doctor ("Dear Dr…") and shows a note: *written to your doctor, not to you* |
| 2 | 🔴 Safety | A wrong digit in a **phone number** was never checked | Phone numbers are now exact-checked like dates and money; a wrong digit gets "Check this" |
| 3 | 🔴 Reliability | A stuck on-device call **blocked every later call** (watchdog gave up but the Nano session kept running); 2 letters in a row timed out | Every model call now carries an abort signal; on a stall the Nano session is destroyed |
| 4 | 🔴 Reliability | Photo reading had a fixed 90s limit, so a slow but working read was cut off | Photo reading now streams and only stops after 60s with no new words; the step shows a live word count |
| 5 | 🔴 Accessibility | **Take a photo / Choose a photo** could not be reached by keyboard or switch access | They are real buttons now |
| 6 | 🟠 Correctness | Action card missed the main payment on the council tax bill | If no action has a date, the checked Easy Read line with the payment date is added to the card |
| 7 | 🟠 Correctness | Dropped "if" conditions ("Payments are due on the 1st" without "if you don't pay by Direct Debit") | Prompt rule: keep "if" conditions with their rule. Seen fixed on re-test |
| 8 | 🟠 Resilience | If the action-card step failed, the whole letter failed | Action-card step failing no longer stops the Easy Read |
| 9 | 🟠 UX | HEIC (iPhone), PDF or broken files showed "could not read on this device" and offered the cloud | Checked first: "This file does not work… take a screenshot" |
| 10 | 🟡 Pictures | "£57.45 a week" showed a clock; "Miss [surname]" showed "missed appointment" | Picture rules fixed, with tests |
| 11 | 🟡 UX | Empty paste did nothing; status chip stayed "Not working" after going back | Message shown; chip resets |
| 12 | 🟡 UX | Cloud error said only "Something went wrong" | "I could not reach Google cloud. Check the internet is on." |
| 13 | 🟡 A11y | Paste box had no label; "This is not advice" footer was 14px | Label added; footer 18px |
| 14 | Regression (caught) | A prompt rule for letters-to-doctors made Nano call a council bill "a letter to your doctor" | Rule removed; detection is done in code instead (fix #1) |

## 3. Other checks

- **Fallback when Nano is missing** (browser without the model): clear message, *Try again* and *Use Google cloud this time*. ✅
- **Cloud path** (consent): works in 3.4s with a registered App Check token. Without a valid token it fails with a clear message. ✅
- **Settings**: background, text size and reading speed apply at once and are remembered. ✅
- **Dialogs**: Settings, Privacy, Original open and close. ✅
- **Contrast**: all checked text ≥ 5.5:1 (WCAG AA needs 4.5:1). ✅ **Tap targets**: none under 44px. ✅ **Language** set. ✅
- **Production build**: 904 KB in total with pictures. No dev tools, no source maps, App Check debug mode off. ✅

## 3b. UI and accessibility pass (21 Nov 2026)

- **axe-core** (dev dependency, `await __axe()` in the console): start screen 0 violations; finished letter 0 violations (fixed: letter screen had no `<h1>`).
- **Screen readers**: lines are no longer announced one by one as they stream; one message instead ("Your Easy Read is ready... 10 lines", "Some dates or money need checking").
- **Focus**: error screens move focus to their heading; going back moves focus to the start heading; Show more moves focus to the first new line.
- **Read aloud** has `aria-pressed` and reads only the lines on screen. **Show more** has `aria-expanded`.
- **Pictures**: every line uses a drawn picture (category picture, then the letter picture); emoji no longer mix in.
- **End of letter**: "Read another letter" button.
- **Broken output**: lines with raw model tokens (`<0x00>`) are dropped (seen on the council tax bill).

## 4. Known issues (not fixed)

- **Length**: real letters give 15–25 lines; Nano ignores the limit. Now handled in the UI: about 8 lines show, plus every line with a date, money, phone number or warning; details nobody acts on (address, account number) and the rest sit behind **Show more**. Council tax bill: 14 lines, 8 shown.
- **Speed**: real photos take 45–75s in total (photo reading 20–35s, sometimes more). The first Easy Read line appears ~2s after reading. The wait now shows the photo and says it can take about a minute.
- **Meaning slips and made-up lines** a code check cannot catch: "You did not refer [the patient]"; on a short GP letter Nano added "If his blood pressure changes, contact me", which the letter does not say. The original is always one tap away, and letters to a doctor now carry a warning note.
- **Photo misreads** are only caught when the two reads disagree. Both reads can make the same mistake.
- **App Check errors** in the console on browsers whose debug token is not registered (development only).
- Not tested: a real phone camera, Android, a real screen reader session (VoiceOver / TalkBack), zoom to 200-400%.
