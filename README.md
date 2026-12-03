# PantryScan

Scan a grocery barcode, get the product, track what's about to expire. Take a
photo of the label and the app reads the expiry date for you, on the phone.

Built with Expo SDK 58 · React Native 0.88 · React 19.3 · TanStack Query v5 · React Native ExecuTorch · TypeScript · expo-router.

**[Download the Android app (APK)](https://github.com/kendurance/pantryscan-v1-native/releases/latest/download/pantryscan.apk)**

|                                                                              Launch                                                                              |                                                                                 Empty pantry                                                                                  |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="assets/images/screenshots/v1.1/app_loading_screen.png" alt="Splash screen: the PantryScan cart logo centred on a pantry-brown background" width="300"> | <img src="assets/images/screenshots/v1.1/no_contents_in_pantry.png" alt="Empty pantry with the tiled jar-and-wheat backdrop and a Scan a barcode call to action" width="300"> |

|                                                                                                            Light                                                                                                             |                                                        Dark                                                         |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------: |
| <img src="assets/images/screenshots/v1.1/pantry_light_mode.png" alt="Pantry list in light mode: expired items grouped under an Expired heading, each row with a coloured expiry line and edit and remove icons" width="300"> | <img src="assets/images/screenshots/v1.1/pantry_dark_mode.png" alt="The same pantry list in dark mode" width="300"> |

|                                                                              Editing an expiry date                                                                               |                                                                                           Settings                                                                                           |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="assets/images/screenshots/v1.1/edit_expiry_date.png" alt="A pantry row expanded to show the Expires on date field with a calendar icon and a Clear button" width="300"> | <img src="assets/images/screenshots/v1.1/settings_light_mode.png" alt="Settings screen: theme selector, reminder lead time and time, notification status, and scanning toggles" width="300"> |

|                                                                           Scan date                                                                           |                                                                                    Capture                                                                                     |
| :-----------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="assets/images/screenshots/v1.2/scan_date_button.png" alt="The Expires on field with a camera button for reading the date from a photo" width="300"> | <img src="assets/images/screenshots/v1.2/scan_capture.png" alt="Camera screen with a wide frame to line the printed date up in, a light toggle, and zoom buttons" width="300"> |

|                                                                                        Confirm                                                                                         |                                                                                             Settings                                                                                             |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="assets/images/screenshots/v1.2/scan_confirm.png" alt="The date read from the label, shown with the cropped photo and Use this date, Adjust, and Retake buttons" width="300"> | <img src="assets/images/screenshots/v1.2/settings_smart_date.png" alt="Smart date reading settings in dark mode: on/off switch, model status, Test on this phone, and storage used" width="300"> |

Real scans, not fixtures. When sorting by expiry, expired items are grouped
at the top, and the rest count down to their reminder date.

## Why this was built

The purpose is to be a real reference implementation of the mobile-specific
problems (permissions, offline state, native capture, scheduled notifications)
rather than a tutorial clone. Each of those has a wrong-but-plausible
solution that only fails on a device, which is the interesting part.

## What it demonstrates

- **Offline-first data:** the TanStack Query cache is persisted (SQLite on
  native, `localStorage` on web) and `onlineManager` / `focusManager` are
  adapted to React Native, where neither `window.focus` nor `navigator.onLine`
  exists.
- **Camera in scan mode:** continuous barcode detection guarded against
  firing many times per second, with the iOS UPC-A/EAN-13 quirk handled.
- **Optimistic mutations:** `onMutate` → `onError` rollback → `onSettled`,
  covered by tests that assert the list returns to its previous state.
- **The full permission lifecycle:** undetermined, granted, deniable, and
  denied-permanently, all four handled rather than the usual two.
- **Scheduled local notifications:** Android channels, with the notification
  id stored on the row so deleting an item cancels its reminder instead of
  leaving an orphaned alert.
- **Configurable reminders:** the lead time and time of day are settings, and
  changing them moves every existing reminder. Rescheduling is debounced and
  never runs twice at once, and each item gets its new reminder before the
  old one is cancelled, so a failure never leaves it with none. An item added
  too late for its normal reminder still gets one before it expires.
- **Settings and a theme override:** System, Light or Dark, saved with a
  synchronous read before the first render so the app never flashes the
  wrong theme, and applied to native UI (tab bar, dialogs, date picker) as
  well as React views.
- **Forgiving removal:** a confirmation dialog, then an Undo toast for a few
  seconds before the delete really happens. Swipe a row to remove it too.
- **A real API client:** Open Food Facts answers `200` with `status: 0` for an
  unknown barcode, so transport success is translated into a domain error.
- **An on-device vision-language model:** the expiry date is read from a photo
  by a small AI model running on the phone, with no server. The model only
  copies the printed text near the date; plain code then finds the date,
  handles month-only labels and day/month order from the device locale, and
  asks when a date could be read two ways. The user always confirms.
- **Model download and storage management:** nothing downloads until the user
  agrees, with the exact size and a warning on mobile data. Downloads resume,
  free space is checked first, and Settings shows the storage used with a way
  to delete it.
- **Crash detection with a graceful step-down:** a model too big for the phone
  gets the app killed with no error to catch. A mark saved before each read
  and cleared after it shows the next launch that the app died mid-read; two
  in a row turn the feature off and say why. Kills in the background do not
  count.
- **Accuracy measured on real labels:** 23 grocery labels photographed on a
  Pixel 11, scored by a script. See [the evaluation](docs/smart-date-eval.md).

## Labs

A reference gallery of native capabilities, kept separate from the product so
neither one distorts the other. Each screen is self-contained:

camera capture · audio recording · notifications · haptics · sensors · toasts ·
date reader (the AI model's raw reply, timings, and evaluation runs)

## Smart date reading

On the add and edit screens, the camera button next to the expiry date opens
a camera. Line the printed date up in the frame, and the app reads it and
asks you to confirm, adjust, or retake. On phones that cannot run it, the app
works as before, with the date picker.

> **Requirements (optional feature)**
>
> - Android 13+ (iOS 17+ is supported by the library, not yet tested)
> - About 625 MB of storage, and 4 GB of RAM or more
> - One-time download, Wi-Fi recommended. Everything runs on your phone;
>   photos never leave the device. The model is deleted with the app, or any
>   time from Settings.
> - Tested on: Pixel 11

**How well it works.** On 23 real labels it offered the right date for 17
(74%). For 4 it found no date, and offered to retake or pick it by hand. Two
were one digit off, which the confirm step is there to catch. A read takes
about 6 seconds on a Pixel 11, loading included. Details in
[the evaluation](docs/smart-date-eval.md).

**The model.** [LFM2.5-VL-450M](https://huggingface.co/LiquidAI/LFM2.5-VL-450M)
by Liquid AI: a 350M-parameter language model with an 86M-parameter image
encoder. The app downloads the build that Software Mansion
[converted for phones](https://huggingface.co/software-mansion/LFM2.5-ExecuTorch)
for React Native ExecuTorch 0.11: it runs on the CPU, with 4-bit weights. It
is licensed under the LFM Open License v1.0, which allows commercial use by
organizations under US$10 million in annual revenue. The Date reader lab
lists the exact files the app downloads.

## Running it

### Prerequisites

| Requirement        | Notes                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Node 22+**       | The database tests use `node:sqlite`, which is not in Node 20.                                                                                                     |
| **Android Studio** | For the SDK and an emulator.                                                                                                                                       |
| **JDK 17**         | Android Studio bundles JDK 25, which React Native's NDK build rejects. `npm run android` finds a 17 automatically, or installs via `mise install java@temurin-17`. |
| **Xcode**          | iOS only.                                                                                                                                                          |

Add to your shell profile (`~/.zshrc`):

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator"
```

### Install and run

```bash
npm install

npm run android     # build and install a development build (first run ~10 min)
npm run ios
npm run web
```

`npm run android` builds a development build: the app with its native code
compiled in, plus a developer menu. Expo Go cannot run PantryScan, because the
on-device AI library (`react-native-executorch`) is native code that Expo Go
does not include.

Day to day, start the bundler and open the installed development build:

```bash
npx expo start --dev-client
```

JavaScript changes still reload instantly. Rebuild with `npm run android` only
after adding or upgrading a package with native code, or changing `app.json`
plugins.

### Test and check

```bash
npm test            # 352 tests: API parsing, SQL, migrations, mutations, reminders, date reading, screens
npm run lint
npx tsc --noEmit
```

CI runs all three on every push.

### Try it without a barcode

An emulator camera cannot scan, so the product route can be opened directly to
exercise the whole path: `/product/<barcode>` on web, or a deep link on a
device:

| Barcode         | Case                                     |
| --------------- | ---------------------------------------- |
| `5000112637922` | Coca-Cola: full data                     |
| `3017620422003` | Nutella: missing quantity                |
| `0000000000000` | Not found (a `200` carrying `status: 0`) |

```bash
# web
open http://localhost:8081/product/5000112637922

# android
adb shell am start -a android.intent.action.VIEW \
  -d "pantryscan://product/5000112637922"
```

## Project layout

```
src/
  app/          # expo-router routes: (tabs), labs/, product/[barcode], settings
  api/          # Open Food Facts client (no React) + query hooks
  db/           # SQLite schema, migrations, pantry queries
  components/   # shared UI, including the four-state PermissionGate
  lib/          # query client, notifications, reminders, preferences, dates, toasts
    expiry-reader/  # smart date reading: model files, reader, parser, crash sentinel
```

Two conventions worth naming: `src/api/` contains no React, so the fetch layer
is testable without rendering; and migrations are versioned with
`PRAGMA user_version`, with a test that upgrades a v1 database to prove
existing rows survive.

## Data

Product data comes from [Open Food Facts](https://openfoodfacts.org), a free,
crowdsourced food database, under the
[Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).
The app credits it in Settings.

The AI model for reading expiry dates is downloaded only after the user
agrees, and kept in the app's own storage: uninstalling the app deletes it.
It is left out of Android backups, so it never crowds out the pantry data
there. Photos taken for a date are deleted once the date is read and the
screen closes. The AI library's anonymous usage report is switched off.

## Design

Icons, splash art, and the background pattern come from a single asset sheet,
which also documents the palette used throughout the app.

<img src="assets/images/pantryscan-asset-sheet.jpeg" alt="Asset sheet: app icon, splash logo, Android adaptive foreground, favicon, background pattern, and the four brand colours" width="700">

|           |                                                    |
| --------- | -------------------------------------------------- |
| `#8B5E34` | Pantry brown: splash and adaptive icon background  |
| `#1f6f4a` | Accent green, also the notification channel colour |
| `#F5E6D3` | Warm beige: light-theme surfaces                   |
| `#4A4A4A` | Charcoal: body text on light surfaces              |

## What comes next

An offline mutation queue so scans made without connectivity are replayed on
reconnect; E2E coverage with Maestro; a seamless tiling asset for the
background, which currently cover-fits rather than repeats; and Gemini Nano
for date reading on phones that have it built in, with no download (the
reader has a single entry point, so it can sit behind it).

## Known limitations

- **Notifications need a development build on Android.** `expo-notifications`
  throws at import in Expo Go since SDK 53, so the module is loaded lazily
  behind a guard and reminders are skipped there.
- **Sensors and haptics are no-ops on web**, and `expo-sensors` has no listener
  support in a browser at all. The labs say so rather than appearing broken.
- **Reminders can arrive a few minutes late on Android.** Without the exact
  alarm permission (which Android 14 reserves for alarm and calendar apps),
  the system may defer them to save battery. For an expiry nudge, that is
  fine.
- **Smart date reading misses some labels.** About 1 in 4 in testing, most
  often when the date is printed among lot codes or stamped on a can. It
  never saves a date without the user confirming it, and it is not offered
  on the web. The model's own card says it is not built for fine-grained
  text reading; the app gets around that by asking it only to copy text and
  checking the result in code.
- **The static web export is an app shell.** The database only exists in the
  browser, so exported pages render once the app loads rather than as
  prerendered HTML.
