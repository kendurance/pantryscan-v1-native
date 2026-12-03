# PantryScan v1.2: Smart Date Reading (on-device AI)

Plan for the next round of work on `kendurance/pantryscan-v1-native`, starting from the v1.1.0 release (Expo SDK 58, RN 0.88, React 19.3).

**How to use this file:** save it as `.claude/PLAN_v1.2.md`. Read the Context section first. Work one phase at a time, one branch and PR per phase. Each phase ends with `npx tsc --noEmit`, `npm run lint`, `npm test`, and `npx expo export -p web` passing, plus a manual check on the Pixel 10.

**Web rule:** `react-native-executorch` is imported only from platform-split files (`*.ts` native, `*.web.ts` stub), the same pattern as `preferences-storage.web.ts` and `confirm.web.ts`. Nothing the web export renders (including `src/app/_layout.tsx`) may import it directly.

**Writing rule (unchanged from v1.1):** no em dashes anywhere: code comments, UI copy, README, commit messages. Use a period, comma, colon, or parentheses.

---

## Context: what was decided and why

### The problem

After scanning a barcode, the user still has to read the expiry date off the package and enter it with the date picker. The goal: take a photo of the printed date and have the app fill it in, with the date picker and a retake option as fallbacks when reading fails.

### Options considered

| Option | What it is | Outcome |
|---|---|---|
| On-device OCR + hand-written parser | Google ML Kit / Apple Vision read the characters, then a rules-based TypeScript parser finds the expiry date (labels like EXP and BEST BY, many date formats, OCR digit mix-ups, ambiguous day/month order) | **Rejected.** The parser is a lot of manual rule-writing, and the result is machine learning but not generative AI. Phase 0 note: the chosen design also ends up with a rules-based parser (D4), but a smaller one: the vision model replaces the OCR step and copies only the text near the date. |
| Cloud vision LLM | Send the photo to a hosted model through a small backend (for example a Cloudflare Worker) | **Rejected.** Requires a backend to hide the API key (the APK is public, so a key in the app would be extracted), plus rate limiting, cost per scan, a privacy opt-in, and it fails offline. |
| Gemini Nano (ML Kit GenAI Prompt API) | Google's model already built into some Android phones; takes image + text, no download | **Deferred.** Works on the Pixel 10, but only on a specific list of newer Android phones, Android only, and requires writing a Kotlin native module. A good later addition behind the same interface (see D7). |
| **Small vision-language model via React Native ExecuTorch** | An open model (Liquid LFM 2.5 VL) downloaded once and run on the phone, the same idea as Vibe running Whisper locally on a laptop | **Chosen.** No Kotlin to write (npm package with React hooks), works on Android and iOS, no backend, no per-scan cost, works offline after download. |

### Facts the decision rests on (verify the numbers against the installed version)

- **Library:** `react-native-executorch` (Software Mansion). Vision-language support arrived in v0.8.0. Requires the New Architecture, which SDK 58 already uses.
- **Packages (verified in Phase 0, 2026-12-02):** `react-native-executorch` 0.11.1 plus its required peer `react-native-blob-util`. Worklets range `>=0.10 <0.14` (we have 0.13.0); Expo's Babel preset already adds the worklets plugin. The background downloader peer and `react-native-executorch-expo-resource-fetcher` serve only the legacy (pre-0.11) API and are not used.
- **API (0.11):** no `initExecutorch` and no fetcher adapter. Models come from the `models` registry (`models.llm.LFM2_5_VL_450M.DEFAULT`, `.XNNPACK_8DA4W`, `.VULKAN_8DA4W`). Load with `download(config, { signal, onProgress })` then `createLLMChatSession(files, options)`, or the `useLLMChatSession` hook. `sendMessage([{ kind: "image", image }, prompt])` takes the image as raw RGB pixels (`ImageBuffer`); the library has no file decoder, so photos are decoded with `jpeg-js` after `expo-image-manipulator` crops and shrinks them. The model preprocessor letterboxes every image into 512x512. Options used: `resetOnTurn: true`, `generationConfig: { maxNewTokens, temperature: 0 }`.
- **A session remembers every photo (found 2026-12-02).** `resetOnTurn` clears only the KV cache; the session still keeps its whole message history, images included, and re-sends all of it every turn. 0.11 has no way to clear the history. In the lab, the vision encoder ran 1, 2, 3... times on successive reads, and later reads answered about earlier photos. So every read needs a fresh session (the lab disposes and recreates it after each read, about 5 s to reload on the emulator), or Phase 1 drives the lower-level `llm.createLLMRunner` directly. Decide in Phase 1 from Pixel load times. Of the emulator results before this fix, only the first read after each model load is valid.
- **Interrupting:** supported. `session.stop()` ends the turn with `finishReason: "cancelled"`.
- **Telemetry:** the library reports an anonymous event to its maintainers on each model download unless `setTelemetryEnabled(false)` is called. `src/lib/on-device-ai.ts` turns it off at startup, which the "photos never leave the device" claim relies on.
- **Backend:** on Android, `DEFAULT` resolves to the first available of QNN (NPU), Vulkan (GPU), XNNPACK (CPU). Which one the Pixel 10 gets, and how it performs against CPU, is a Phase 0 measurement. Measured (2026-12-03): no QNN libraries are bundled, so `DEFAULT` gives Vulkan, whose LFM 2.5 VL output is gibberish on both the emulator and a Pixel 11. The app must request `XNNPACK_8DA4W` explicitly, never `DEFAULT`.
- **Models:** `LFM2_5_VL_450M` and `LFM2_5_VL_1_6B`. The docs list the family at 376 MB to 2.36 GB combined, so roughly 400 MB for the small one and up to about 2.4 GB for the large one.
- **RAM (estimates, not yet measured):** under 1 GB for 450M, 2 to 3 GB for 1.6B while running. The library's setup guide asks for at least 4 GB of device RAM for LLMs.
- **Minimum OS:** the library docs say Android 13 and iOS 17, but its Android `minSdkVersion` is 26 (Android 8.0). The app's default was 24. **Decided 2026-12-02:** the app's minimum is now Android 8.0 (API 26), set with `expo-build-properties` in `app.json`; Android 7.x is dropped. The Android 13 requirement stays a runtime check (`capability.ts`).
- **Expo Go cannot run it.** The project moves to a development build.
- **Model file management is not built in (0.11).** The fetcher has download progress, abort (with resume), and `forceDownload`, but no list, size, or delete functions; those were legacy API. PantryScan builds its own (Phase 2). Files are cached as `<dir>/react-native-executorch/<djb2 hash of URL>_<file name>`, where `<dir>` is the app's external files directory on Android (`getExternalFilesDir`, still app-private and deleted on uninstall) and Documents on iOS. The library sizes a download with a `HEAD` request reading `x-linked-size`, then `content-length`.
- **Test device:** Pixel 10.

### Reliability expectations

Shiny packaging is not the main risk. Small models tend to fail by misreading digits in tiny dot-matrix print (8/0/6, 1/7), picking the wrong date (pack date or lot code instead of expiry), or inventing a date when none is legible. The design handles all three with a mandatory confirm screen (photo shown next to the date that was read), a prompt that allows "NONE", validation in code, and retake/manual fallbacks. Accuracy is measured on real labels before deciding whether Enhanced is worth recommending (Phase 6).

### Weak or older phones

A phone can pass the spec check and still not have enough free memory at the moment of use. The OS then kills the app (it does not crash the phone). Static checks are not enough, so the plan adds a crash sentinel that detects a kill mid-read and steps down (Enhanced to Standard, then off), a timeout, a test run before enabling Enhanced, and testing on a low-RAM emulator (Phase 4).

### How to describe this feature (interviews, README, applications)

- **Accurate:** "Reads expiry dates from a photo using a vision-language model that runs entirely on the phone (React Native ExecuTorch). No backend, works offline, photos never leave the device. It detects when a phone can't handle the model and degrades gracefully."
- **Avoid:** claiming production LLM experience, or implying it works on every phone. Quote the accuracy numbers from Phase 6, not impressions.

---

## Decisions (defaults chosen, change before starting if you disagree)

| # | Question | Default |
|---|---|---|
| D1 | Default model | **Standard** (`LFM2_5_VL_450M`). **Enhanced** (`LFM2_5_VL_1_6B`) is optional in Settings. **Superseded by D12:** Standard is the only model. |
| D2 | Feature on by default? | **On**, but nothing downloads until the user taps "Scan date" for the first time and agrees to a download prompt that shows the exact size. |
| D3 | Model switching | A transaction: download the new model, run the test (Phase 5), then **commit** (delete the old model, set the preference) or **roll back** (delete the new model). Both models are on disk only during the switch (about 2.8 GB for Standard plus Enhanced), so check free space first. Only one model kept on disk in normal use. **Superseded by D12:** with one model there is nothing to switch to; removed in Phase 6.5. |
| D4 | Prompt output format | The model copies the printed text near the date, line by line, exactly as printed, or replies `NONE`. Code (the parser) finds the expiry date in that text and converts it. Not `YYYY-MM-DD` from the model: in Phase 0 the 450M model scored 0 of 7 that way, because it reads text well but cannot convert it. Not JSON (structured output is not documented for these models, and small models follow simple formats more reliably). |
| D5 | Timeouts | Two separate limits: **load** (model into memory, starts at 30 seconds) and **read** (generation only, 20 seconds). Either one falls back to the date picker. Tune both after Phase 6. |
| D6 | Crash step-down | Two consecutive unfinished foreground reads on the same model trigger a step down (Enhanced to Standard, Standard to off). The counter resets when the model changes. **Changed by D12:** the only step is Standard to off. |
| D10 | Day/month order | Default from the device locale, not a fixed US rule. Use the built-in `Intl` (for example the order of the `day` and `month` parts from `new Intl.DateTimeFormat(undefined).formatToParts(...)`), with no new dependency. In Phase 1, confirm on the Pixel that Hermes returns the phone's region here; add `expo-localization` only if it does not. Confirmed (2026-12-03): Hermes on the Pixel 11 reports the locale `en-US` and month-first order, so `expo-localization` is not needed. When a numeric date is valid both ways, the confirm screen shows both readings and the user picks. |
| D11 | Past dates | A scanned date in the past is allowed with a warning (the Expired section exists for this). This deliberately differs from the picker, which keeps `minimumDate` at today. |
| D7 | Architecture seam | Everything goes through one function, `readExpiryDate(imageUri, options)`, so Gemini Nano (or anything else) can be added later without touching the UI. |
| D8 | iOS | Out of scope for building and testing in v1.2, but no Android-only code in the shared layer. |
| D9 | Web | Feature hidden entirely. |
| D12 | Enhanced model | **Dropped (2026-12-03).** In the Phase 6 evaluation on the Pixel 11 (`docs/smart-date-eval.md`), Enhanced got 8 of 23 labels right (35%) against Standard's 17 of 23 (74%), and replied about 3 times slower (9.9 s against 3.5 s median). It mostly stopped after the "BEST BY:" line. It did read 3 labels Standard missed, but not enough to justify a 2.4 GB download, a slower read, and the switching machinery (D3). Standard is the only model; Phase 6.5 removes Enhanced and everything that exists only for it. Prompt tuning for Enhanced is not pursued. |
| D13 | Reading upside-down labels | **Not pursued (2026-12-03).** Each extra orientation is a whole extra read (about 3 s each on Standard), and an automatic retry cannot tell an upside-down date from a photo with no date in it. A "Flip and retry" button was considered and rejected too: the user can turn the item and retake, which costs the same. |

---

## Phase 0: Development build and feasibility spike

Branch: `chore/dev-build-and-executorch-spike`

This phase is a go/no-go gate. If the Standard model does not reach the accuracy threshold (step 7) on the Pixel 10 in reasonable time, stop and revisit (Gemini Nano is the fallback option).

1. **Update `AGENTS.md`:** it already points at the SDK 58 docs. Add the React Native ExecuTorch docs URL.
2. **Development build:**
   - `npx expo install expo-dev-client`.
   - `eas.json` already has a `development` profile (`developmentClient: true`, internal distribution). Build once with `eas build --profile development -p android`, or run locally with the Pixel plugged in using `npm run android` (already wraps the JDK 17 script).
   - Document the new daily workflow in the README's Running it section: `npx expo start --dev-client`. JavaScript changes still hot reload. Native dependency changes need a rebuild.
3. **Compatibility checks before installing (record findings in the PR description):**
   - The library's compatibility table lists a version that supports RN 0.88 / Expo SDK 58.
   - Done: see Facts (packages, API, telemetry). Only `react-native-blob-util` is needed beside the library.
   - **Android minSdk impact.** Done: the library forces API 26, not 33; the app now targets Android 8.0+ (see Facts, Minimum OS).
   - Whether a running generation can be interrupted. Done: yes, `session.stop()` (see Facts). The "busy, Retake disabled" fallback in Phases 1 and 3 is not needed unless a device test shows `stop()` returning late.
   - Exact model constant names and file sizes in the installed version.
4. **Install** `react-native-executorch`, `react-native-blob-util`, `expo-image-manipulator`, and `jpeg-js`. Startup setup (`setTelemetryEnabled(false)`) lives in the platform-split `src/lib/on-device-ai.ts` / `.web.ts`, called from `src/app/_layout.tsx` (see the Web rule).
5. **Spike screen:** add `src/app/labs/date-reader.tsx` and list it on the Labs tab as "Date reader". It should:
   - Take a photo (reuse the camera capture lab's approach).
   - Download the Standard model with a progress bar.
   - Send the photo with a draft prompt and show the raw model output, model load time, and read time.
   - This screen stays as a permanent lab (it becomes the evaluation tool in Phase 6).
6. **APK size:** note the preview APK size before and after adding the library. Native libraries add some size even before any model is downloaded. A universal APK carries the native libraries for every ABI; if the increase is large, set `reactNativeArchitectures=arm64-v8a` for preview builds (Apple Silicon emulators are arm64, so the Phase 4 emulator test still works).
   - Done (2026-12-02, local universal release builds): `main` 133 MB, this branch 216 MB (+83 MB). The ExecuTorch libraries add about 37 MB for arm64-v8a and 45 MB for x86_64, and nothing for 32-bit ABIs: the library ships no 32-bit code, so on a 32-bit phone a universal APK would install without it and could crash at startup (`initOnDeviceAi` imports it). Preview builds are now arm64-v8a only (`ORG_GRADLE_PROJECT_reactNativeArchitectures` in `eas.json`), measured at 84.6 MB with only arm64-v8a libraries inside (about 46 MB before, estimated). Development builds and iOS are unchanged; Play Store bundles split by ABI on their own.
7. **Early accuracy check:** photograph the 20 to 30 real labels described in Phase 6 now, and run them all through the Standard model on the spike screen. Go/no-go threshold: at least 70% exact matches on the set. Keep the photos for Phase 6.
   - Done (2026-12-03, Pixel 11, Android 17, 12 GB; full tables in `.claude/date-reader-eval.md`). 23 real labels through the lab's camera box, no manual cropping. Standard (450M, XNNPACK CPU): **18 of 23 (78%)** counting retakes, 15 of 23 (65%) first try, 2.6 to 3.9 s per read. Enhanced (1.6B, CPU): 14 of 23 (61%), 8.5 to 11.6 s per read; it often stops after the label word ("BB", "EXP:"). Vulkan (GPU) output is gibberish on the Pixel as on the emulator.
   - The passing prompt asks the model to copy all printed text near the date ("copy lines"), not to answer as `YYYY-MM-DD`. Asking for `YYYY-MM-DD` scored 0 of 7 on the emulator: the small model reads text well but cannot convert it. D4, the Phase 1 prompt, and `parse-response.ts` were updated to match (2026-12-03): the parser does the format conversion and picks the labelled line.
   - Some wrong reads are plausible dates (Liquid IV read as 10May2027 for 19May2027) and pass every code check, so the always-confirm screen is essential.

**Decision (2026-12-03): go.** Build v1.2 on the Standard model with the XNNPACK (CPU) build. Enhanced did worse than Standard on the held-out labels and is three times slower, so it is not recommended; whether to offer it at all is decided in Phase 6.

Acceptance: on the Pixel 10, the label set meets the threshold, and accuracy, load time, and read time are written in the PR description. Go/no-go decision recorded.

---

## Phase 1: Expiry reader core (no UI)

Branch: `feat/expiry-reader-core`

Create `src/lib/expiry-reader/`. Everything here is plain TypeScript except the one file that talks to the library, so most of it is unit-testable.

1. **`types.ts`**
   ```ts
   type SmartDateModelId = "standard" | "enhanced";
   type ReadResult =
     | { kind: "found"; date: string /* YYYY-MM-DD */; raw: string; imageUri: string }
     | { kind: "ambiguous"; options: [string, string] /* both YYYY-MM-DD, locale default first */; raw: string; imageUri: string }
     | { kind: "none"; raw: string; imageUri: string }
     | { kind: "error"; reason: "timeout" | "unavailable" | "model-missing" | "busy" | "cancelled" | "failed"; message?: string };
   ```
   As built (2026-12-03): `imageUri` is the cropped photo for the confirm screen; `busy` (another read is running or winding down) and `cancelled` (the caller aborted) were added.
2. **`models.ts`:** the model registry. For each id: library model constant, display name ("Standard", "Enhanced"), approximate size label, minimum RAM for offering it. Phones report less than their marketed RAM (a "4 GB" phone often reports about 3.5 to 3.7 GB), so compare `Device.totalMemory` against a margin: start with 3.5 GB for Standard and 5.5 GB for Enhanced; adjust after Phase 6.
3. **`prompt.ts`:** exports the prompt string (D4). Keep it in TypeScript so it can be tuned with a reload instead of a rebuild. Start from the Phase 0 winner:
   ```
   Copy all the text printed near the expiry or best-by date, line by line, exactly as printed.
   Reply with only that text, or NONE if no date is legible.
   ```
   - Never put example dates in the prompt: in Phase 0 the 450M model copied them into its answers.
   - Rules about which date to choose (EXP over MFG, ignore lot codes) are not followed reliably by the model, so they live in the parser, not the prompt.
4. **`parse-response.ts`:** turns the copied text into a `ReadResult`. Pure function, heavily tested; the Phase 0 replies in `.claude/date-reader-eval.md` are the first test cases.
   - **Formats seen on real labels:** `28MAY2026` (DDMMMYYYY), `OCT052029` (MMMDDYYYY), `AUG2226` and `JUL2527` (MMMDDYY), `SEP 07 28`, `Jun.29.2027`, `JUN2027` and `2027/JUL` (month only), `MAY 27` (month and two-digit year), `11/2027` and `EXP 12/28` (MM/YYYY, MM/YY), `09/30/29` and `03/06/2025` (numeric day and month), `040917` (MMDDYY digits), `JUN 13.2030`. Allow common misreads in month names (`MY` for MAY) and digits (O for 0, S for 5).
   - **Choosing the line:** prefer a date after an expiry label (EXP, EXPIRES, USE BY, BEST BY, BEST IF USED BY, BEST BEFORE, BB, BBE); reject dates after MFG, PKD, PACKED, PROD, PACKING DT. With no label, take the only date-like text.
   - **Never dates:** times (`11:57:16`, `15:22`), lot codes (`L14 50228`, `LOT S26C230`), and preambles the model sometimes adds ("The text printed near the expiry date is:").
   - Month and year only means the last day of that month. Two-digit years are 20YY.
   - `NONE` with no date becomes `none`; if the reply also contains a date ("NONE EXP 12/28"), the date wins.
   - Rejects impossible dates (2026-02-30) and anything outside a sane window (one year in the past to ten years ahead) as `none`. In Phase 0 this caught every far-off misread (2005, 2007, 2009, 2012, 2016).
   - Garbage, several different expiry dates, or empty output becomes `none`.
   - Day/month order (D10): takes the locale order as a parameter. A numeric date that is valid both ways becomes `ambiguous`, with the locale's reading first. Test both locales and the ambiguous cases.
5. **`prepare-image.ts`:** written in Phase 0 for the spike: crops to the frame, shrinks to 512 px on the longest side, decodes to RGB with `jpeg-js`. Phase 1 adds tests (with the native modules mocked) and deletes its output file after the read.
6. **`capability.ts`:** `getSmartDateSupport()` returns `{ supported, reason?, allowedModels }` using:
   - Platform (web is never supported).
   - CPU: 64-bit ARM only. The library has no 32-bit build (Phase 0 step 6); development builds still include 32-bit code.
   - OS version (Android 13+, iOS 17+).
   - `Device.totalMemory` from `expo-device` (already installed) against each model's minimum.
7. **`read-expiry-date.ts`:** the single seam (D7). `readExpiryDate(imageUri, { modelId, timeoutMs, signal })`:
   - Prepares the image, runs the model with the prompt, caps the output length (copied lines need a few dozen tokens; the lab uses 96, which also stops the occasional repeating loop), parses the response.
   - Uses the `XNNPACK_8DA4W` model build, never `DEFAULT` (Vulkan output is gibberish; see Facts).
   - Uses a fresh `LLMChatSession` for every read, or drives `llm.createLLMRunner` directly: a session re-sends all earlier photos on each turn (see Facts). Measure the reload cost on the Pixel and choose. Built with a fresh session per read (2026-12-03): on the emulator, recreating the 450M session took about 0.35 s once the files were cached. On the Pixel 11, a whole read through `readExpiryDate` (load plus read) took 4.1 to 5.3 s, against 2.6 to 3.9 s for a read alone in Phase 0, so loading adds about 1.5 s. Kept: the runner-level alternative is not worth it.
   - Enforces the load and read timeouts (D5); interrupts the generation if the library supports it.
   - Allows only one read at a time. If generation cannot be interrupted, exposes a "busy" state so the UI can disable Retake until the abandoned run ends.
   - Deletes the captured and cropped image files from the cache when the read ends, whatever the result (photos never leave the device, and do not linger on it). As built: the confirm screen must show the cropped photo, so on `found`, `ambiguous`, and `none` it is returned as `imageUri` and the capture screen deletes it, along with its own captured photo, when it closes. On errors the reader deletes it.
   - Lives in a platform-split file; `read-expiry-date.web.ts` returns `{ kind: "error", reason: "unavailable" }`.
   - Never throws: every failure becomes an `error` result.
8. **Jest:** a basic mock of `react-native-executorch` is already in `src/test/setup.ts` (Phase 0). Extend it as needed.

Acceptance: tests for `parse-response` (at least 15 cases, including ambiguous day/month in both locales), `prompt` (snapshot test, so every prompt change shows up in review), `capability` (platform, OS version, RAM boundaries), and `readExpiryDate` with the mocked model (found, none, timeout, model throws).

---

## Phase 2: Preferences and model management

Branch: `feat/smart-date-models`

1. **Preferences** (`src/lib/preferences.ts`, extend the existing validated store; adding fields needs no version bump):
   - `smartDateReading: boolean`, default `true` (D2).
   - `smartDateModel: SmartDateModelId`, default `"standard"`.
2. **Health record**, stored separately from user preferences (for example a second key in the same kv store), because it is app state rather than a setting:
   - `inFlight: { modelId, startedAt } | null` (the crash sentinel, used in Phase 4).
   - `consecutiveUnfinished: number`.
   - `lastReadMs`, `lastLoadMs` (shown in Settings and the Labs screen).
   - `testRuns: { [modelId]: { ms: number; ok: boolean } }` (Phase 5 test button).
3. **`src/hooks/use-smart-date-models.ts`:** one hook the UI uses for everything about model files:
   - Status per model: `not-downloaded` | `downloading` (with percent) | `ready` (with size on disk).
   - `getDownloadSize(modelId)`: the library has no size API in 0.11, so sum `HEAD` requests over the model's three URLs (`x-linked-size`, else `content-length`), the same way the library does. The consent prompt shows the real size instead of a hardcoded number.
   - `download(modelId)`, `cancelDownload()`.
   - `switchModel(to)` as a transaction (D3), in steps the Settings screen drives: `beginSwitch(to)` checks free space for both models and downloads `to`; the Phase 5 test runs; then `commitSwitch()` deletes the previous model and updates the preference, or `rollbackSwitch()` deletes `to`. A failed or cancelled download, or a rollback, leaves the previous model and preference untouched. If the app is killed mid-switch, clean up the half-finished side on next launch.
   - `deleteAll()` and `totalBytesOnDisk`: own implementation over the cache folder (see Facts), using `react-native-blob-util`'s file system API, since that is where the library resolves the folder. Status `ready` means all three of a model's files exist at their cache paths. Keep the path logic in one module, with a test pinning it against the library version, because a library change to the cache layout would orphan files.
4. **Android backup exclusion.** Android Auto Backup includes the app's files by default and has a small per-app quota. A model file could push the app over the quota and stop the pantry database from being backed up too. Exclude the model directory (on Android the library stores files under the app's external files directory, `getExternalFilesDir()/react-native-executorch/`, so the rule uses the `external` domain) from backup using backup rules applied through a config plugin. Verify the current Android rules format (`dataExtractionRules` for Android 12+, `fullBackupContent` for older) in the Android docs.
5. **Uninstall behavior:** no work needed. The model folder is inside the app's own storage, which Android and iOS delete on uninstall. State this in the README.

Acceptance: tests for the switch transaction (old model kept when the new download fails or is rolled back; old model deleted only on commit; recovery after a mid-switch kill), preference parsing with the new fields (valid, missing, invalid), and health record parsing. Manual: download, switch, delete all on the Pixel, checking storage in Android Settings each time.

As built (2026-12-03):
- `health.ts`: the health record, key `smart-date-health`; it also stores `pendingSwitch`, so a switch survives a kill. `readExpiryDate` records `lastLoadMs` and `lastReadMs` after each successful read.
- `model-files.ts` (plus a web stub) holds all file and network operations: bytes on disk (including `.partial` files), deleting one model (keeping any file the other model also uses) or the whole folder, the folder total, free space (`df`, the external volume on Android), the HEAD size lookup, and the download.
- `model-store.ts` holds the statuses (`checking` is added until the disk has been read) and the transaction. Free space must cover the remaining bytes plus 300 MB headroom; if the server does not report a size, the registry's `approxBytes` is used. A failed or cancelled switch download rolls back by itself. `beginSwitch` first settles a leftover switch for a different target the same way launch recovery does, so it never deletes the model in use. `commitSwitch` refuses until `to` is fully downloaded, and it resets `consecutiveUnfinished` (D6).
- `recoverSwitch()` runs from `initOnDeviceAi()` at launch (native only).
- `src/hooks/use-smart-date-models.ts` wraps it all, and it re-reads the disk when a screen using it mounts.
- Removed in Phase 6.5 (D12): the switch transaction, `recoverSwitch` at launch, `pendingSwitch`, `smartDateModel`, and the shared-file guard in `deleteModelFiles`. The store now holds one `status`, and the hook is `use-smart-date-model.ts`.
- The backup plugin is `plugins/with-model-backup-exclusion.js`. It needs a native rebuild before the Pixel check.

---

## Phase 3: Capture flow

Branch: `feat/scan-expiry-date`

### Entry points

1. Add a **"Scan date"** button (camera icon) next to the date field in `src/components/expiry-date-field.tsx`. Both callers (`add-to-pantry.tsx` on the product screen, and the row edit mode in `(tabs)/index.tsx`) render `ExpiryDateField`, so the button and all result handling live in that one component and the callers do not change.
2. Show it only when `smartDateReading` is on and `getSmartDateSupport().supported` is true. Otherwise the field looks exactly as it does in v1.1.
3. **First use:** if the selected model is not downloaded, show a consent sheet first: "Smart date reading needs a one-time {exact size} download. It runs entirely on your phone." Use `@react-native-community/netinfo` (already installed) to add "You're on mobile data." when not on Wi-Fi. Buttons: **Download** (shows progress, then continues to the camera) and **Not now**. Never download without this prompt.

### Capture screen

Route: `src/app/scan-expiry.tsx`, presented as a modal.

1. `CameraView` in photo mode (not barcode mode).
2. A short frame overlay with the hint "Fit the date inside the box". Make it shorter and a little narrower than the Phase 0 lab's box (0.85 of the width, 2.5:1): on the Pixel, extra label text inside the box pulled the model off the date (liquid smoke, pasta). Tune the size on the Pixel; if two-line dates ("BEST BY" above the date) get cut off, add a toggle between a strip and a taller box. A user-resizable box is left out on purpose: zoom covers most of the need.
3. Flashlight toggle (glare and dim cupboards are common failures).
4. Pinch to zoom on the live preview: drive `CameraView`'s `zoom` prop (0 to 1) from a pinch gesture with `react-native-gesture-handler` (already installed; expo-camera has no built-in pinch on Android). Consider a small 1x / 2x button for one-handed use. Zoom lets the user fill the box with the date from a distance the lens can still focus at; moving closer instead blurs it (popcorn on the Pixel).
5. Shutter button. After capture: crop to the frame, show a "Reading…" state with the cropped image visible.
6. Load the model when this screen opens and release it when the screen closes (the library's hooks dispose on unmount). Do not keep it loaded app-wide.

### Result screen (same route, next state)

Always confirm; never save a date without the user's tap.

| Result | Shows | Actions |
|---|---|---|
| `found` | Cropped photo, the date in large type ("Dec 5, 2026"), and a note if the date is already in the past (D11) | **Use this date** (primary), **Retake**, **Adjust** (opens the date picker set to the date that was read: most wrong reads on the Pixel were one digit off, such as May 10 for May 19) |
| `ambiguous` | Cropped photo, "Read as 05/12/27. Which is it?" (D10) | **Dec 5, 2027** / **May 12, 2027** (locale reading first), **Retake**, **Pick manually** |
| `none` | Cropped photo, "Couldn't find a date in this photo" | **Retake**, **Pick manually** |
| `error: timeout` | "This is taking too long on this phone" | **Pick manually**, **Retake** (disabled with "Finishing up…" while an uninterruptible run is still busy) |
| other `error` | Short plain message | **Pick manually**, **Retake** |

### Returning the date to the caller

The capture screen is only ever opened by `ExpiryDateField`, so there is one mechanism: a small in-memory "pending result" store keyed by a request id that the field passes in, read by the field when the modal closes. The result is a date (passed to `onChange`), "adjust" with the date that was read (opens the date picker starting on that date), or "pick manually", which sets the field's existing `isPicking` state to open the date picker as it does today. Document this in a code comment.

Acceptance: screen tests for each result state with `readExpiryDate` mocked. Manual on the Pixel: product screen flow and row edit flow both fill the date; Retake and Pick manually work from every state; Adjust opens the picker on the date that was read; pinch zoom works and the zoomed date reads; back gesture cancels cleanly.

As built (2026-12-03):
- **Route and flow:** the route is `src/app/scan-expiry.tsx`, a modal titled "Scan date". It hands off to `ScanExpiryFlow` (`src/components/scan-expiry/`), which runs these stages in one screen: checking, consent, camera, reading, result. The consent prompt is the first stage of the same route, not a separate sheet. A `model-missing` result returns to it.
- **Model loading (differs from step 6):** the model loads for each read and is freed after it, because `readExpiryDate` needs a fresh session per photo (Phase 0). A load took about 1.5 s on the Pixel. Nothing stays in memory while the camera is open.
- **Frame:** 0.75 of the width, 3:1 (`scan-frame.ts`). Still to tune on the Pixel.
- **Zoom:** pinch moves `zoom` by 0.3 for each doubling of finger distance. For one-handed use, zoom out and zoom in buttons sit above the shutter and step by 0.05 (5% of the range); tapping the level between them resets it. There is no 2x preset, because the zoom range differs per phone.
- **Reading state:** shows the framed part of the full photo, and Retake stays available. A new photo waits for a stopped read to wind down instead of failing as busy.
- **Ambiguous dates:** the message is "The date on the label can be read two ways. Which is it?" The raw reply is the whole copied text, so the matched token is not quoted.
- **Adjust on a past date:** the picker's minimum drops to that date, so the picker can show it.
- **Returning the result:** `scan-requests.ts` holds the outcome under the request id, and `ExpiryDateField` takes it in `useFocusEffect`.

---

## Phase 4: Protecting weaker phones

Branch: `feat/smart-date-safety`

1. **Crash sentinel** (D6):
   - Before loading or running the model, write `inFlight = { modelId, startedAt }` to the health record. Clear it when the read finishes, fails normally, or the user cancels.
   - Also clear it when `AppState` moves to background. Only a kill while the app is in the foreground says anything about memory; a user swiping the app away, or the OS reclaiming a backgrounded app, should not count.
   - On app launch, if `inFlight` is still set, the app was killed mid-read: increment `consecutiveUnfinished` and clear `inFlight`. Reset the counter after any completed read, and when the selected model changes.
   - When `consecutiveUnfinished` reaches 2: Enhanced steps down to Standard; Standard turns `smartDateReading` off. Show a one-time message on next launch, for example: "Smart date reading was turned off because it closed the app on this phone. You can try again in Settings."
2. **Timeout:** wired in Phase 1 (D5). Record slow reads in the health record. After three reads over the timeout in a row, show a suggestion in Settings to switch to Standard or turn the feature off. Do not change anything automatically for slowness alone.
3. **Footprint rules** (check they all hold): model loaded only on the capture screen; image cropped and downscaled; output capped; one read at a time.
4. **Low-RAM emulator test:** in Android Studio's Device Manager, create an emulator with 3 GB and one with 4 GB of RAM (Android 13+). Run both models on each. The goal is to see out-of-memory kills happen and confirm the sentinel catches them, not to measure speed. Record what happened in the PR.

Acceptance: unit tests for sentinel logic (unfinished read counted on launch, not counted after going to background, counter reset after success and on model change, step-down at 2, message shown once). Manual: force-stop the app during a read twice and confirm the step-down and message.

As built (2026-12-03):
- **Sentinel (`sentinel.ts`):** `readExpiryDate` sets the mark just before the model loads, so a read that never reaches the model (missing model, image error) is not marked. The mark is cleared when the read ends. An abandoned load or generation keeps the mark until it has wound down, because it still holds the model's memory. A read that starts while the app is in the background is not marked. On return to the foreground mid-read, the mark is written again.
- **Counters:** a completed read resets both counters. Cancelled or failed reads change neither. A timeout adds to `consecutiveSlow` but is not an unfinished read. `commitSwitch` resets `consecutiveUnfinished` (Phase 2).
- **Step-down:** Enhanced to Standard also deletes the Enhanced files (only one model is kept, D3). Standard to off keeps the Standard files, so turning the feature back on needs no download. The notice is stored in the health record and shown once as an alert by `useSmartDateNotice` in the root layout.
- **Slow reads:** `shouldSuggestChange()` is true after 3 timeouts in a row. The Settings line that uses it is Phase 5.
- **Footprint rules hold:** the model loads only for a read (the scan screen and the Labs tool) and is freed after it; the image is cropped to the frame and downscaled to 512 px; output is capped at 96 tokens; one read runs at a time (`busy`, including wind-down).
- Removed in Phase 6.5 (D12): the Enhanced to Standard step-down and the `commitSwitch` counter reset. The step-down is Standard to off only, and the mark no longer records a model id.
- **Development aids:** a log line `[smart-date] read started` in development builds, and a "Turn it back on" button in the Labs Model storage panel until the Settings toggle exists.

---

## Phase 5: Settings section

Branch: `feat/smart-date-settings`

Add a **Smart date reading** section to `src/app/settings.tsx`, using the existing `Section`, `FieldLabel`, `SwitchRow`, and chip components so it matches the rest of the screen.

1. **Toggle:** "Read dates from photos".
   - Turning it off with a model on disk asks: "Also delete the downloaded model ({size})?"
2. **Model choice:** Standard / Enhanced, each showing its status from `useSmartDateModels`: *Not downloaded*, *Downloading 42%*, *Ready (376 MB)*.
   - Enhanced is disabled with a reason when the phone's RAM is below its minimum.
3. **"Test on this phone":** runs the selected model on a bundled sample label photo and shows the time, for example "Read in 3.2 s". Switching to Enhanced runs it automatically as the middle step of the D3 transaction (download, test, then commit or roll back). If the test is slow (over half the read timeout) or the app dies during it (sentinel catches it, and launch-time cleanup rolls back the switch), recommend staying on Standard and let the user choose: **Keep Enhanced** commits, **Stay on Standard** rolls back.
   - The sample photo must be Kips's own photo of a real label (add it under `assets/images/`), not an image from the web.
4. **Storage row:** "AI models are using {size}" with **Delete all models** (confirm dialog via the existing `confirm` helper). After deleting, the feature stays on and asks to download again on next use.
5. **Unsupported phones:** the whole section shows "Not supported on this phone" with the reason (OS version or memory), and nothing else.
6. **Performance line:** last load and read time from the health record, in secondary text.

Acceptance: settings screen tests for supported, unsupported, downloading, and ready states (model hook mocked). Manual: every path on the Pixel.

As built (2026-12-03):
- **Where it lives:** the section is `src/components/smart-date-settings.tsx`, shown between Scanning and About. `Section` and `SwitchRow` moved into `src/components/settings-rows.tsx` so both files can use them. The section is hidden on the web (D9).
- **Sample photo:** `assets/images/sample-label.jpg` is a crop from the Phase 1 Pixel run (paprika jar, "BB SEP 07 28", read correctly as 2028-09-07), cut down to 270×204 so only the label shows. The date is far enough ahead to stay inside the read window until late 2029. `model-test.ts` runs the test. It counts as slow when the reply time alone (`lastReadMs`) is over 10 s, half the read timeout; `ok` means it read 2028-09-07 exactly.
- **Switching models:** picking the other model asks first (exact size, and mobile data noted), then `beginSwitch`. Enhanced is tested automatically and kept if the test is not slow. Otherwise a panel offers **Keep Enhanced** or **Stay on Standard**. The panel also shows for any downloaded switch still waiting, for example after leaving Settings mid-switch. Switching to Standard is kept without a test.
- **Crash during the switch test:** the sentinel does not count it, because it was not the model in use. Launch recovery rolls the switch back, and a one-time alert says the app stayed on Standard (notice `test-crashed`).
- **Turning it off:** this stops a running download. If the current model is on disk, the app asks "Also delete the downloaded model ({size})?" with Delete and Keep. `confirm` gained an optional `cancelLabel` for this.
- **Low memory:** `Chip` gained `disabled`, used for Enhanced on phones below its memory minimum, with the reason in the model's status line.
- **Downloading from Settings:** when the selected model is not on disk (after Delete all, or never downloaded), a **Download {model}** button appears. It asks first with the size, checks free space, then downloads. Tapping the chip of the model already selected does nothing, so nothing downloads by accident.
- **Labs:** the temporary "Turn it back on" button is gone; the Model storage panel keeps its counters line.
- Removed in Phase 6.5 (D12): model chips, switching, the Keep / Stay panel, the `test-crashed` notice, and `Chip`'s `disabled`. Settings shows "Model: {status}", a **Download model** button when it is missing, and the slow-read line suggests turning the feature off. The test result is saved once (`testRun`), not per model.

---

## Phase 6: Accuracy evaluation

Branch: `chore/smart-date-eval`

This produces the evidence for the README and for deciding whether Enhanced is worth recommending.

1. Use the 20 to 30 label photos taken in Phase 0 (add more if gaps showed up). Mix: cans, jars, bottles, boxes, dot-matrix print, embossed or stamped dates, labels with both a pack date and an expiry date, and at least a few numeric dates where day and month are both 12 or under. Phase 0 already has the Standard baseline; this phase adds Enhanced and prompt tuning.
2. Extend the Labs "Date reader" screen to run a photo through both models and show both answers and times side by side.
3. Record results in `docs/smart-date-eval.md`: one row per label with label type, the correct date, Standard's answer and time, Enhanced's answer and time. Summary at the top: accuracy for each model and median read time on the Pixel 11.
   - Keep the photos out of git (size). If a few small cropped examples are useful in the README, add those only.
4. Use the results to tune the prompt, the timeout (D5), and the RAM minimums (`models.ts`). Re-run after each prompt change and note the before and after.

Acceptance: `docs/smart-date-eval.md` exists with real numbers. Thresholds in code match the findings.

As built, tooling (2026-12-03):
- **Lab "Both models" backend:** reads each photo through `readExpiryDate` with Standard, then Enhanced (the app's prompt, parser, timeouts and fresh session), and shows the two runs side by side. Loading it downloads both models if needed. App reader runs record the model, load time, reply time and total; failures (timeouts) are recorded too.
- **Lab camera frame:** now the scan screen's (`scan-frame.ts`, 0.75 wide, 3:1) instead of the Phase 0 box, so the evaluation measures what ships.
- **Lab "Evaluation label" fields:** the item and its correct date (`YYYY-MM-DD`, or `YYYY-MM` for month-only), saved with each run.
- **Answer key:** `scripts/smart-date-eval-key.json` holds the correct dates of the known set (the Phase 0 Pixel items and the held-out set), so in the lab only the item name is typed. Names are matched loosely (all words of an alias must appear). A run with a correct date typed in uses that instead, and names that match nothing are listed as not scored.
- Removed in Phase 6.5 (D12): the "Both models" backend and the 1.6B backend. App reader runs still record `modelId: "standard"`, which the script scores on.
- **`scripts/smart-date-eval.mjs`:** scores the pulled `runs.jsonl` per item and model. It counts first and final attempts; a two-way date counts as right when the right reading is offered; it prints the medians. Its output goes into `docs/smart-date-eval.md`.

Results (2026-12-03), in `docs/smart-date-eval.md`: 23 items, one photo each, both models on the same photo. Standard got 17 of 23 right (74%), 2 wrong dates (both one digit off), median reply 3.5 s. Enhanced got 8 of 23 (35%), no wrong dates, median reply 9.9 s; it mostly stops after the "BEST BY:" line. Enhanced read 3 labels Standard missed (and an upside-down one). Timeouts, the 10 s test threshold, and the prompt are unchanged; the doc shows why. The memory minimums still wait on the Phase 4 low-memory emulator test.

---

## Phase 6.5: Drop the Enhanced model (D12)

Branch: `refactor/drop-enhanced-model`

Removes Enhanced and everything that exists only for it, so Phase 7 documents and ships one model. Nothing to migrate: v1.2 has not been released, so no real install has Enhanced downloaded or selected. On the development Pixel, **Delete all models** clears its files. The reading path is unchanged: `readExpiryDate`, the prompt, the parser, the scan screen, the sentinel's mark, and the D7 seam stay as they are.

1. **Model registry and capability:** remove `enhanced` from `SmartDateModelId`, `SmartDateModels`, and `modelConfig`. Keep one memory minimum (Standard's 3.5 GB). Decide whether `SmartDateModelId` and `allowedModels` still earn their place with one model, or become a single constant and a plain `supported` check; prefer the simpler shape as long as the D7 seam (adding Gemini Nano later behind `readExpiryDate`) stays easy.
2. **Preferences:** remove `smartDateModel`. A value stored by a development build is ignored by the parser (unknown keys are dropped), so no version bump.
3. **Model store:** remove the switch transaction (`beginSwitch`, `commitSwitch`, `rollbackSwitch`, `recoverSwitch`) and its launch call in `initOnDeviceAi`. Keep status, download, cancel, delete, delete all, free-space check, and the download size lookup. `deleteModelFiles`'s guard for files shared between models goes too.
4. **Health record:** remove `pendingSwitch`. `testRuns` keeps one result instead of one per model. Stored fields from development builds are ignored by the parser.
5. **Sentinel:** the step-down is Standard to off only. Remove the Enhanced to Standard branch and its deletion of Enhanced, the `stepped-down` notice, the `test-crashed` notice, and the switch-test exception.
6. **Settings:** remove the model chips, the switch flow, and the Keep / Stay panel. Keep the on/off switch with its delete prompt, the Download button, "Test on this phone" (Standard, with no keep-or-go-back step), the timings line, the slow-read suggestion (now: turn it off), and storage with Delete all models. Remove `Chip`'s `disabled` if nothing else uses it.
7. **Labs:** remove the 1.6B backends and the "Both models" mode from the Date reader, and Enhanced from the Model storage panel. Keep the App reader backend, the evaluation label fields, and `scripts/smart-date-eval.mjs` with its answer key (it already handles one model).
8. **Plan and docs:** update the as-built notes that describe removed behavior with a short "removed in Phase 6.5" line rather than rewriting history. Keep `docs/smart-date-eval.md` as the record of why Enhanced was dropped, with one line at the top pointing to D12.
9. **Tests:** delete the tests of removed behavior, and update the rest. Then run prettier, tsc, lint, the full suite, the web export (no native AI code in the bundle), and the em dash check.

Acceptance: no reference to Enhanced, `LFM2_5_VL_1_6B`, or the switch transaction left in `src/` (except the eval script's answer key and history notes in this plan). All checks pass. Manual on the Pixel: Delete all models, download Standard from Settings, scan a date, test on this phone, and turn the feature off and on.

As built (2026-12-03):
- **Shape:** the model id is gone. `models.ts` exports one `SmartDateModel` (name, size label, rough bytes, 3.5 GB memory minimum), `getSmartDateSupport()` returns `{ supported, reason? }`, and `model-files`, `model-store`, `readExpiryDate`, and `runModelTest` take no model argument. The D7 seam is unaffected: a second engine (Gemini Nano) would sit behind `readExpiryDate`, not in the model registry.
- **Hook:** `useSmartDateModels` is now `useSmartDateModel`, returning `{ status, totalBytesOnDisk }` and the actions.
- **Stored data:** development builds' `smartDateModel`, `pendingSwitch`, `testRuns`, the `stepped-down` and `test-crashed` notices, and `inFlight.modelId` are ignored by the parsers, with tests for that. No version bump.
- **Lab backends:** the "450M, auto (GPU if supported)" backend is gone too (Vulkan was ruled out in Phase 0). The two left share the app's model files: **App reader (what ships)**, the default, and **Custom prompt** (the lab's own session, for trying prompts, with streaming and the prepare / prefill / decode split). A **Model in use** section shows where the model comes from (`SmartDateModel.about`: Liquid AI's LFM2.5-VL-450M, converted by Software Mansion, the XNNPACK 8da4w build, the LFM Open License v1.0) and the exact file URLs from `modelConfig()`.
- **Kept on purpose:** "Delete all models" still deletes the whole library folder, so files left by older development builds (Enhanced included) go too. `scripts/smart-date-eval.mjs` still knows both models, so it can re-score the Phase 6 runs.

---

## Phase 7: README and release v1.2.0

Branch: `chore/release-v1.2.0`

1. Bump `version` in `app.json` to `1.2.0`.
2. README updates (no em dashes):
   - **What it demonstrates:** on-device vision-language model, model download and storage management, crash detection with graceful step-down, accuracy measured on real labels (link to the eval doc).
   - **Requirements** section:
     > **Smart date reading (optional)**
     > - Android 13+ (iOS 17+ supported by the library, not yet tested)
     > - About {measured} MB of storage, 4 GB of RAM or more
     > - One-time download, Wi-Fi recommended. Everything runs on your phone; photos never leave the device. Models are deleted with the app, or any time from Settings.
     > - Tested on: Pixel 11
     >
     > On other phones the app works as before, using the date picker.
   - **Running it:** development build instructions from Phase 0 (Expo Go no longer runs the app).
   - New screenshots: Scan date button, capture screen, confirm screen, Settings section.
3. `eas build -p android --profile preview`. Same package ID and keystore as before, so it installs over v1.1.0 and keeps pantry data. Note the new APK size in the release notes.
4. GitHub release `v1.2.0`, APK attached as `pantryscan.apk` so the README's `releases/latest/download/pantryscan.apk` link keeps working.

---

## Later (not v1.2)

- **Gemini Nano path** behind `readExpiryDate` for supported Android phones: no download, possibly faster. Requires a small Expo native module in Kotlin (`npx create-expo-module --local`, `com.google.mlkit:genai-prompt`).
- **iOS build and testing**, including the iOS 17 deployment target.
- **Live detection** that reads the date without pressing the shutter (would require switching camera libraries).
