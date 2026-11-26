# EasyRead: My Own Letters

Photograph a hard letter (bank, GP, council, benefits, energy) and get a private Easy Read version:
short lines, one idea per line, a picture per line, a "What to do and by when" card, and read aloud.

Built for the Google #BuildHybridAI hackathon. All AI goes through **Firebase AI Logic** hybrid inference.

**Try it:** <https://easyread-letters.web.app>. Use desktop Chrome with Gemini Nano for the private on-device path. In any other browser, the app offers the Google cloud after you say yes. Pick a sample letter, or take a photo of a letter.

## Privacy by design

| Data | Where it runs | Inference mode |
|---|---|---|
| Letter photo → text | On device (Chrome Gemini Nano) | `ONLY_ON_DEVICE` |
| Letter facts + Easy Read lines | On device | `ONLY_ON_DEVICE` |
| Cloud fallback | Google cloud, **only after the user ticks the consent box** | `ONLY_IN_CLOUD` |
| Read aloud | Browser speech, on device | none |

We never use `PREFER_ON_DEVICE` for letter content. A silent fallback would send personal data to the cloud.

## Safety checks (`src/checks.ts`)

- Every date and money amount shown must appear **exactly** in the letter text. If not, a red **Check this with someone** badge appears.
- Whole-value matching: `4 December` does not pass inside `14 December`, and `£1,250` does not pass inside `£1,250.00`.
- Lint: 12 words max per line, no colons, semicolons, dashes or brackets, no false reassurance ("you do not need to do anything").
- "Things I might have missed": dates and amounts in the letter that the Easy Read output never mentions.

## Run it locally (web, desktop Chrome)

```bash
npm install
cp .env.example .env   # fill in your Firebase web config
npm run dev
npm test               # safety check unit tests
```

### Turn on Gemini Nano in Chrome (one time)

1. Chrome 139 or newer on desktop. Needs about 22 GB free disk and 16 GB RAM or a GPU with more than 4 GB VRAM.
2. Open `chrome://flags` and enable:
   - `#prompt-api-for-gemini-nano`
   - `#prompt-api-for-gemini-nano-multimodal-input` (needed for photos)
   - `#optimization-guide-on-device-model` → **Enabled BypassPerfRequirement** if your machine is borderline
3. Restart Chrome.
4. Open `chrome://on-device-internals` and check the model status. The first run in the app downloads it, which can take several minutes.

### Firebase setup

1. Create a Firebase project. Add a **Web app** and copy its config into `.env`.
2. **AI Logic**: enable it with the Gemini Developer API.
3. **App Check**: register the web app with reCAPTCHA Enterprise and put the site key in `.env`.
   In dev, the app prints a debug token in the browser console. Add it under App Check > Apps > Manage debug tokens. Never commit it.
4. Deploy: `npx firebase-tools deploy --only hosting` after `npm run build`.

## Test data

`src/samples.ts` has synthetic letters only. No real names, addresses or account numbers.

## Licence

Apache 2.0. See [LICENSE](LICENSE).
