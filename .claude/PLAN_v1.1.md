# PantryScan v1.1: Polish + Settings

Plan for the next round of work on `kendurance/pantryscan-v1-native` (Expo SDK 58, RN 0.88, React 19.3).

**How to use this file:** save it as `.claude/PLAN_v1.1.md` in the repo. Work one phase at a time, one branch and PR per phase. Each phase ends with `npx tsc --noEmit`, `npm run lint`, and `npm test` passing, plus a manual check on the Android device.

**Writing rule for anything user-facing or in docs (README, comments, UI copy, commit messages):** no em dashes. Use a period, comma, colon, or parentheses instead.

---

## Decisions (defaults chosen, change before starting if you disagree)

| # | Question | Default | Why |
|---|---|---|---|
| D1 | Where does Settings live? | Gear icon in the Pantry screen header, opening a `/settings` stack screen | Tabs are for places you visit constantly. Settings is visited rarely. A 4th tab would also crowd Labs, which is already a "developer" destination. |
| D2 | How does Remove protect against mistakes? | Confirmation dialog now. Undo toast is a later nice-to-have. | A dialog is simple and predictable. Undo is nicer UX but needs a delayed delete plus reminder rescheduling on undo. |
| D3 | Icon library | `expo-symbols` (already installed, ~58.0.5) | Supports `name: { ios, android, web }` with Android weights, so one API covers all three platforms. No new dependency, and it matches the SF Symbol / Material names the tab bar already uses. |
| D4 | Reminder lead options | On the day, 1, 2, 3, 5, 7 days before (default 3) | A short chip list is faster to use than a stepper and covers real use. |
| D5 | Android package ID mismatch (finding 9) | Keep `solutions.kendurance.pantryscannative` | A new ID installs as a separate app: v1.0.0 users would lose their SQLite pantry and scheduled reminders, and EAS would generate a new keystore. Users never see the ID, so tidiness is not worth breaking the upgrade path. |
| D6 | Scope of the no-em-dash rule | Everywhere, including existing text | Phase 0 sweeps existing comments, UI copy and README so the rule holds across the codebase, not just in new work. |

---

## Findings from reviewing the current code

These are root causes behind the issues seen on device, plus a few problems found while reading.

1. **The white box under "Expires on" is a theming bug, not a missing style.** `ExpiryDateField`'s outer `ThemedView` has no `type`, so it defaults to `theme.background`, which is `#ffffff` in light mode and `#000000` in dark mode. It sits inside a `backgroundElement` card, so it shows up as a white (or black) slab with no padding. Fix by making that container transparent and styling the section deliberately (Phase 1).
2. **Items that expire within the lead time never get a reminder.** `reminderDateFor()` subtracts 3 days and `scheduleExpiryReminder()` returns `null` if that time is already past. An item added with an expiry of tomorrow (like the Dentyne in the screenshots) gets no reminder at all. Fixed in Phase 4.
3. **The notification body is hardcoded** to "expires in 3 days" via `ReminderLeadDays`. It will be wrong as soon as lead days are configurable, and is already wrong for case 2.
4. **`Alert.alert` does nothing on web** (react-native-web no-ops it). Any confirm dialog needs a web fallback.
5. **Dark mode is detected by comparing hex strings** (`theme.background !== "#ffffff"` in `app-background.tsx` and `expiry-date-field.tsx`). This will break once the theme can be overridden. Replace with the resolved color scheme.
6. **"Urgent" expiry styling is nearly invisible.** It only switches text between `text` and `textSecondary`, two similar grays.
7. **Tap targets are too small.** Edit/Done/Remove are bare 14px text with no padding, around 20px tall. Minimum should be 44pt (iOS) / 48dp (Android). They also lack `accessibilityRole="button"`.
8. **The sort chips overflow with no hint.** "Added" is clipped at the screen edge and nothing signals that the row scrolls.
9. **Package ID mismatch in `app.json`:** `ios.bundleIdentifier` is `solutions.kendurance.pantryscan` but `android.package` is `solutions.kendurance.pantryscannative`. Known and kept on purpose (see D5).
10. **`AGENTS.md` points at the SDK 57 docs**, but the project is on SDK 58.

---

## Phase 0: Housekeeping and shared building blocks

Branch: `chore/v1.1-foundations`

1. Update `AGENTS.md` to point at `https://docs.expo.dev/versions/v58.0.0/`.
2. Em dash sweep (D6): replace every em dash in comments, UI copy and the README (`grep -rn "—" src README.md`; `src/app/labs/*` has several). Rewrite each so it still reads well, using a period, comma, colon or parentheses. En dashes in the "A–Z" / "Z–A" sort labels are not em dashes and stay.
3. Create `src/components/icon.tsx`: a thin wrapper around `SymbolView` from `expo-symbols` (D3). Takes a `name` as `{ ios, android, web }`, `size` (default 20) and `themeColor` (a `ThemeColor` key) so icons follow light/dark automatically.
4. Create `src/components/button.tsx`, used everywhere a button exists today:
   - Variants: `primary` (filled, brand green), `secondary` (`backgroundSelected` fill), `ghost` (no fill, for row actions), `destructive` (red text or fill).
   - Optional `icon` (leading) and `iconOnly` mode. In `iconOnly` mode, `accessibilityLabel` is required by the type.
   - `minHeight: 44`, plus `minWidth: 44` in `iconOnly` mode so icon buttons are not narrow targets. `accessibilityRole="button"`, pressed state, disabled state.
5. Create `src/components/field-label.tsx`: small uppercase or semibold label with letter spacing, `textSecondary` color. Used for "Expires on" and every settings section heading.
6. Add semantic colors to `Colors` in `theme.ts` for both schemes: `danger`, `warning`, `success`, `accent` (brand green). Check contrast on both `backgroundElement` surfaces (aim for 4.5:1 on text).

Acceptance: no visual change yet. `grep -rn "—" src README.md` returns nothing. New components have at least a render test each.

---

## Phase 1: Pantry row and date field polish

Branch: `feat/pantry-row-polish`

### Pantry row

Target layout (collapsed):

```
┌───────────────────────────────────────────────┐
│ [img]  Dentyne Ice Spearmint            ✎  🗑 │
│        Dentyne                                │
│        ⚠ Expires tomorrow                     │
└───────────────────────────────────────────────┘
```

1. Replace the Edit and Remove text with `Button variant="ghost" iconOnly`:
   - Edit: pencil icon, label "Change expiry date for {name}". While editing, swap to a check icon labelled "Done".
   - Remove: trash icon in `danger` color, label "Remove {name}".
   - Stack them vertically on the right (pencil above trash), as the text actions were before.
2. Expiry line gets an icon and real color:
   - Expired: alert icon, `danger` color, "Expired {n} days ago" (or "Expired yesterday").
   - Today / tomorrow / within lead time: clock icon, `warning` color. Lead time is hardcoded to 3 days until Phase 4, then reads `prefs.reminderLeadDays` so the row color and the reminder agree.
   - Later: calendar icon, `textSecondary`.
   - No date: calendar-question or calendar-blank icon, `textSecondary`, "No expiry set".
3. Missing thumbnail: show a centered package/food icon inside the placeholder instead of an empty square.
4. Make the expiry line itself tappable to open edit mode (bigger target, discoverable), in addition to the pencil.

### Expiry date field (used in the row and on the product screen)

Target layout (expanded inside a row):

```
├───────────────────────────────────────────────┤
│ EXPIRES ON                                    │
│ ┌──────────────────────────┐                  │
│ │ 📅  Dec 2, 2026        ▾ │   Clear          │
│ └──────────────────────────┘                  │
└───────────────────────────────────────────────┘
```

1. Fix the root cause: outer container `backgroundColor: "transparent"`.
2. In the row, separate the edit area from the main content with a hairline divider and `paddingTop: Spacing.three`.
3. "Expires on" uses `FieldLabel`.
4. The date control becomes an input-style field, not a chip:
   - Leading calendar icon, trailing chevron-down.
   - 1px border (`textSecondary` at low opacity), `borderRadius: Spacing.two`, `minHeight: 44`, full width or at least 200px.
   - Placeholder text "Set a date" when empty.
   - `accessibilityRole="button"`, `accessibilityHint="Opens a date picker"`.
5. "Clear" becomes `Button variant="ghost"` with an x icon.
6. Web: keep `<input type="date">` but style it to match (same border, radius, height). Replace the hex-string dark check with the resolved scheme (see Phase 3; until then use `useColorScheme()`).
7. On the product screen, add the label and also a short helper line under the field: "We'll remind you before it expires." (or the configured lead time once Phase 4 lands).

### Sort chips

1. Show direction with an arrow icon on the active chip (arrow up/down) alongside the existing word ("Soonest", "A to Z").
2. Fix the overflow: either shrink chip padding so all four fit at common widths, or add a right-edge fade so the scroll is discoverable. Prefer fitting.

### Other clickables

Audit every `Pressable` in `src/app` and `src/components` (product screen buttons, empty state "Scan a barcode", Labs buttons) and move them onto `Button` with an icon where it helps: scan icon on "Scan a barcode", plus icon on "Add to pantry", refresh icon on "Try again".

Acceptance: screenshots in light and dark match the sketches. All row actions are at least 44pt tall. Screen reader announces each action as a button with a useful label. Existing pantry screen tests still pass, updated for new labels.

---

## Phase 2: Confirm before removing

Branch: `feat/confirm-remove`

1. Create `src/lib/confirm.ts`:
   ```ts
   export function confirm(opts: {
     title: string;
     message?: string;
     confirmLabel: string;
     destructive?: boolean;
   }): Promise<boolean>;
   ```
   - Native: `Alert.alert` with Cancel (`style: "cancel"`) and the confirm button (`style: "destructive"` when `destructive`). Resolve on press. Also resolve `false` on Android back-dismiss (`cancelable: true` plus `onDismiss`).
   - Web: `window.confirm(...)`. Put this in `confirm.web.ts` the same way the project already splits other platform files.
2. Remove flow: `confirm({ title: "Remove Dentyne Ice Spearmint?", message: "Its expiry reminder will be cancelled too.", confirmLabel: "Remove", destructive: true })`, then call the mutation only if true.
3. After removal, show a success toast via the existing helper in `src/lib/toast.ts`: "Removed {name}".

Acceptance: test that cancelling leaves the item and does not call the mutation, and confirming removes it. Mock `confirm` in the screen test.

Later (not this phase): undo toast instead of a dialog. Optimistically hide the row, wait ~5s, then delete and cancel the reminder. Tapping Undo restores the row.

---

## Phase 3: Preferences store and theme override

Branch: `feat/preferences-and-theme`

### Preferences store

1. Create `src/lib/preferences.ts`:
   ```ts
   type ThemePreference = "system" | "light" | "dark";
   type Preferences = {
     theme: ThemePreference;          // default "system"
     reminderLeadDays: number;        // default 3, one of D4's options
     reminderTime: { hour: number; minute: number }; // default 09:00
   };
   ```
2. Back it with `expo-sqlite/kv-store` (already used for the query cache). Use the **sync** API (`getItemSync`) for the initial read so the saved theme applies on the very first render, with no light/dark flash. Store one JSON blob under a single key with a `version` field so the shape can change later.
3. Web: the project already has a `.web.ts` storage split for the query cache. Mirror it with `localStorage`, wrapped in try/catch. `app.json` sets `web.output: "static"`, so the server has no `localStorage`: read prefs behind the same `useSyncExternalStore` hydration guard used in `use-color-scheme.web.ts`, returning defaults on the server.
4. Expose it through a React context: `PreferencesProvider` plus `usePreferences()` returning `{ preferences, setPreference(key, value) }`. Mount it in `src/app/_layout.tsx` above `ThemeProvider`.
5. Validate on read: unknown or malformed values fall back to defaults, never crash.

### Theme override

1. Native: call `Appearance.setColorScheme(...)` once at startup, right after the sync prefs read and before the first render, and again whenever the preference changes. React Native's `useColorScheme` already follows this, so every existing caller (`useTheme`, `_layout.tsx`) updates with no hook changes, and native-drawn UI follows too: `NativeTabs`, the Android date picker dialog, `Alert`, the status bar. Check the RN 0.88 docs for the exact value that resets to system (it has been `null` and `"unspecified"` in different versions).
2. Web: react-native-web does not implement `Appearance.setColorScheme`, so `src/hooks/use-color-scheme.web.ts` applies the preference itself (preference when `light` or `dark`, otherwise the system value).
3. Optional, for consistency: have root `_layout.tsx` import `useColorScheme` from `@/hooks/use-color-scheme` rather than `react-native` directly.
4. Remove the two `theme.background !== "#ffffff"` checks. Use the resolved scheme.

Acceptance: switching theme in Phase 4's screen updates every screen, the tab bar and the date picker immediately, and survives an app restart with no flash. Unit tests for preference parsing (valid, missing, malformed, unknown version).

---

## Phase 4: Settings screen and configurable reminders

Branch: `feat/settings`

### Route and entry point

1. New route `src/app/settings.tsx`, registered as a `Stack.Screen` in the root layout with a header titled "Settings" and a back button.
2. Gear icon `Button` (iconOnly, label "Settings") in the Pantry screen header, aligned right on the same line as the "Pantry" title. Visible even when the pantry is empty.

### Screen content

Grouped sections, each with a `FieldLabel` heading and a `backgroundElement` card:

**Appearance**
- Theme: three-option segmented control, "System / Light / Dark", using `@expo/ui/community/segmented-control` (already installed). Add icons (phone, sun, moon) if the component supports them.

**Reminders**
- Remind me: chips for "On the day", "1 day", "2 days", "3 days", "5 days", "7 days" before.
- At: time field styled like the date field from Phase 1 (clock icon), opening `DateTimePicker mode="time"`. Web: `<input type="time">`.
- Summary line under both: "You'll get a reminder 3 days before an item expires, at 9:00 AM."
- Notification permission status row: "Allowed" with a check, or "Off" with a button that opens system settings (`Linking.openSettings()`). On Android Expo Go and on web, show "Not available here" using the existing `notificationsSupported` flag.
- "Send a test reminder" button: schedules a notification ~5 seconds out using the same title/body formatting as real reminders. This replaces waiting until 9 AM to check the wording.

**About**
- App version (from `expo-constants`).
- "Product data from Open Food Facts" with a link to openfoodfacts.org. Their data is ODbL licensed and attribution is expected.
- Link to the GitHub repo.
- Link to Labs (optional, keeps Labs discoverable if it is ever removed from the tabs).

### Reminder logic changes (`src/lib/notifications.ts`)

1. `reminderDateFor(expiresOn, prefs)` uses `prefs.reminderLeadDays` and `prefs.reminderTime` instead of the constants.
2. **Fix finding 2:** if the computed time is already past but the item has not expired, fall back to the next upcoming reminder time on or before the expiry date. Only return `null` when there is no such time left (the item expires today and today's reminder time has passed, or it already expired).
3. Body text matches the days remaining when the reminder fires: "expires today", "expires tomorrow", "expires in N days". Local notification content is fixed when it is scheduled, so compute it at schedule time from the final `fireAt` vs `expiresOn` (after any fallback from item 2).
4. New `rescheduleAllReminders(db, prefs)`:
   - Reads every item with an `expires_on`.
   - For each: schedule the new reminder, write the new id, then cancel the old one (same order as `useUpdatePantryExpiry` so a failure never leaves an item with no reminder).
   - Run it only when `reminderLeadDays` or `reminderTime` changes (never on theme changes), debounced so dragging the time picker does not reschedule repeatedly.
   - Guard against overlapping runs: a debounce alone does not stop a second run from starting while the first is still awaiting. Chain onto an in-flight promise, or queue a single follow-up run.
   - Invalidate `pantryKeys.all` afterwards.
5. Mutations (`useAddToPantry`, `useUpdatePantryExpiry`) read the current preferences instead of the constants. Pass prefs in rather than reading global state inside `lib/`, so the functions stay testable.
6. Delete the `ReminderLeadDays` constant once nothing uses it.

Acceptance:
- Tests for `reminderDateFor`: normal case, lead time already passed (falls back), expires today before/after reminder time, already expired, lead of 0 days.
- Tests for body text for 0, 1, and N days.
- Test that `rescheduleAllReminders` cancels old ids and stores new ones, and skips items without a date.
- Manual: set reminder time to 2 minutes from now with lead "On the day" on an item expiring today, and the notification arrives. Android may deliver date triggers a few minutes late (Doze, inexact alarms), so a short delay is the OS, not a bug. "Send a test reminder" is the reliable check for wording.

---

## Phase 5: Small polish (pick any)

- **Persist the last sort choice** in preferences so it survives restarts.
- **Scan feedback toggles** in Settings: beep sound and haptics on successful scan (the beep asset already exists).
- **Expired items section header:** group expired items under an "Expired" heading at the top when sorting by expiry.
- **Pull to refresh** is not needed (local data), but a **swipe-to-delete** gesture on rows is a natural mobile pattern once the confirm flow exists.
- **Empty states with icons:** Pantry empty state gets a large scan icon above the text.
- **Undo toast** for remove (see Phase 2 note).
- **Fix the web static export.** `npx expo export --platform web` fails with "Failed to statically export route: (tabs)" with two errors during the server render: `ReferenceError: Audio is not defined` from `useAudioPlayer` (Labs audio recorder), and `useSQLiteContext must be used within a <SQLiteProvider>` (the pantry screen's queries run before the database provider is available on the server). Both were already broken before v1.1 work started, and `npm run web` in development is unaffected. Likely fix: keep native-only hooks out of the server render (render those screens only on the client, or give them `.web.tsx` variants), or switch `web.output` to `"single"` if static HTML is not needed.

---

## Phase 6: Release v1.1.0

1. Bump `version` in `app.json` to `1.1.0`.
2. Update README: new screenshots (row with icons, edit state, Settings in light and dark), add Settings and configurable reminders to "What it demonstrates", note the Open Food Facts attribution. No em dashes.
3. `eas build -p android --profile preview`. Same package ID and keystore as v1.0.0 (D5), so v1.1.0 installs over it as an upgrade and keeps existing pantry data.
4. GitHub release `v1.1.0` with the APK attached as `pantryscan.apk` (same filename, so the README's `releases/latest/download/pantryscan.apk` link keeps working). Release notes list the user-facing changes.
