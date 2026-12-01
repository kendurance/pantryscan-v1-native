import { Appearance, Platform } from "react-native";

import { preferencesStorage } from "@/lib/preferences-storage";

export type ThemePreference = "system" | "light" | "dark";

export type ReminderTime = { hour: number; minute: number };

export type Preferences = {
  theme: ThemePreference;
  /** Days before expiry that the reminder fires; one of `ReminderLeadOptions`. */
  reminderLeadDays: number;
  /** Local time of day the reminder fires. */
  reminderTime: ReminderTime;
};

/** The lead times offered in Settings. */
export const ReminderLeadOptions = [0, 1, 2, 3, 5, 7] as const;

export const DefaultPreferences: Preferences = {
  theme: "system",
  reminderLeadDays: 3,
  // Late morning is more useful than midnight for a "use it soon" nudge.
  reminderTime: { hour: 9, minute: 0 },
};

const StorageKey = "preferences";

/** Bump when the stored shape changes, and migrate in `parsePreferences`. */
const StorageVersion = 1;

const ThemePreferences: readonly ThemePreference[] = ["system", "light", "dark"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isIntegerInRange(value: unknown, min: number, max: number) {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

/**
 * Reads stored preferences, falling back to the default for anything missing
 * or invalid. Never throws: a corrupt value must not stop the app launching.
 * Fields are validated one at a time, so one bad field does not discard the
 * others.
 */
export function parsePreferences(raw: string | null): Preferences {
  if (!raw) return DefaultPreferences;

  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return DefaultPreferences;
  }

  // An unknown version may mean a shape this build does not understand, such
  // as after a downgrade, so none of it is trusted.
  if (!isObject(stored) || stored.version !== StorageVersion) {
    return DefaultPreferences;
  }

  const { theme, reminderLeadDays, reminderTime } = stored;

  return {
    theme: ThemePreferences.includes(theme as ThemePreference)
      ? (theme as ThemePreference)
      : DefaultPreferences.theme,
    reminderLeadDays: (ReminderLeadOptions as readonly unknown[]).includes(
      reminderLeadDays,
    )
      ? (reminderLeadDays as number)
      : DefaultPreferences.reminderLeadDays,
    reminderTime:
      isObject(reminderTime) &&
      isIntegerInRange(reminderTime.hour, 0, 23) &&
      isIntegerInRange(reminderTime.minute, 0, 59)
        ? { hour: reminderTime.hour as number, minute: reminderTime.minute as number }
        : DefaultPreferences.reminderTime,
  };
}

export function serializePreferences(preferences: Preferences): string {
  return JSON.stringify({ version: StorageVersion, ...preferences });
}

/**
 * Points native-drawn UI (tab bar, alerts, the date picker dialog, the status
 * bar) at the chosen theme. react-native-web has no equivalent; there the
 * `useColorScheme` hook applies the preference by itself.
 */
function applyNativeColorScheme(theme: ThemePreference) {
  if (Platform.OS === "web") return;
  Appearance.setColorScheme(theme === "system" ? "unspecified" : theme);
}

/*
 * A small external store rather than React context: `useSyncExternalStore`
 * gives web a server snapshot for static rendering, there is no provider to
 * mount, and reminder scheduling can read the current values outside a
 * component.
 */

let current: Preferences | null = null;
const listeners = new Set<() => void>();

/** The current preferences, loaded from storage on first access. */
export function getPreferences(): Preferences {
  if (!current) {
    current = parsePreferences(preferencesStorage.getItem(StorageKey));
    applyNativeColorScheme(current.theme);
  }
  return current;
}

/** Defaults, for the static web render, which has no storage to read. */
export function getServerPreferences(): Preferences {
  return DefaultPreferences;
}

export function subscribeToPreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setPreference<K extends keyof Preferences>(
  key: K,
  value: Preferences[K],
): void {
  const next = { ...getPreferences(), [key]: value };
  current = next;
  preferencesStorage.setItem(StorageKey, serializePreferences(next));
  if (key === "theme") applyNativeColorScheme(next.theme);
  listeners.forEach((listener) => listener());
}

/**
 * Loads preferences and applies the saved theme. Call once at module scope in
 * the root layout, so it runs before the first render and the app never
 * flashes the wrong theme.
 */
export function initPreferences(): void {
  getPreferences();
}

/** Test-only: forget the loaded value so the next read hits storage again. */
export function resetPreferencesForTests(): void {
  current = null;
  listeners.clear();
}
