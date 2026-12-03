import { Appearance, Platform } from "react-native";

import {
  DefaultPantrySort,
  type PantrySort,
  type PantrySortDirection,
  type PantrySortField,
} from "@/db/pantry";
import type { SmartDateModelId } from "@/lib/expiry-reader/types";
import { preferencesStorage } from "@/lib/preferences-storage";

export type ThemePreference = "system" | "light" | "dark";

export type ReminderTime = { hour: number; minute: number };

export type Preferences = {
  theme: ThemePreference;
  /** Days before expiry that the reminder fires; one of `ReminderLeadOptions`. */
  reminderLeadDays: number;
  /** Local time of day the reminder fires. */
  reminderTime: ReminderTime;
  /** The last pantry sort, restored on the next launch. */
  pantrySort: PantrySort;
  /** Beep on a successful scan. */
  scanSound: boolean;
  /** Vibrate on a successful scan. */
  scanHaptics: boolean;
  /** After confirming a removal, offer a few seconds to undo it. */
  undoRemove: boolean;
  /**
   * Offer "Scan date" beside the expiry field (D2). On by default; nothing
   * downloads until the user agrees to the download prompt.
   */
  smartDateReading: boolean;
  /** Which model reads dates (D1). Changed only by a committed switch (D3). */
  smartDateModel: SmartDateModelId;
};

/** The lead times offered in Settings. */
export const ReminderLeadOptions = [0, 1, 2, 3, 5, 7] as const;

export const DefaultPreferences: Preferences = {
  theme: "system",
  reminderLeadDays: 3,
  // Late morning is more useful than midnight for a "use it soon" nudge.
  reminderTime: { hour: 9, minute: 0 },
  pantrySort: DefaultPantrySort,
  scanSound: true,
  scanHaptics: true,
  undoRemove: true,
  smartDateReading: true,
  smartDateModel: "standard",
};

const StorageKey = "preferences";

/**
 * Bump when the stored shape changes incompatibly, and migrate in
 * `parsePreferences`. Adding a field needs no bump: a missing field already
 * falls back to its default.
 */
const StorageVersion = 1;

const ThemePreferences: readonly ThemePreference[] = [
  "system",
  "light",
  "dark",
];
const SortFields: readonly PantrySortField[] = [
  "expiry",
  "name",
  "brand",
  "added",
];
const SortDirections: readonly PantrySortDirection[] = ["asc", "desc"];
const SmartDateModelIds: readonly SmartDateModelId[] = ["standard", "enhanced"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isIntegerInRange(value: unknown, min: number, max: number) {
  return (
    Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max
  );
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

  const {
    theme,
    reminderLeadDays,
    reminderTime,
    pantrySort,
    scanSound,
    scanHaptics,
    undoRemove,
    smartDateReading,
    smartDateModel,
  } = stored;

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
        ? {
            hour: reminderTime.hour as number,
            minute: reminderTime.minute as number,
          }
        : DefaultPreferences.reminderTime,
    pantrySort:
      isObject(pantrySort) &&
      SortFields.includes(pantrySort.field as PantrySortField) &&
      SortDirections.includes(pantrySort.direction as PantrySortDirection)
        ? {
            field: pantrySort.field as PantrySortField,
            direction: pantrySort.direction as PantrySortDirection,
          }
        : DefaultPreferences.pantrySort,
    scanSound: booleanOr(scanSound, DefaultPreferences.scanSound),
    scanHaptics: booleanOr(scanHaptics, DefaultPreferences.scanHaptics),
    undoRemove: booleanOr(undoRemove, DefaultPreferences.undoRemove),
    smartDateReading: booleanOr(
      smartDateReading,
      DefaultPreferences.smartDateReading,
    ),
    smartDateModel: SmartDateModelIds.includes(
      smartDateModel as SmartDateModelId,
    )
      ? (smartDateModel as SmartDateModelId)
      : DefaultPreferences.smartDateModel,
  };
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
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
