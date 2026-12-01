import { useSyncExternalStore } from "react";

import {
  getPreferences,
  getServerPreferences,
  setPreference,
  subscribeToPreferences,
  type Preferences,
} from "@/lib/preferences";

/**
 * The user's saved preferences, re-rendering when any of them change.
 *
 * During the static web render (and hydration) this returns the defaults,
 * then the stored values once running in the browser.
 */
export function usePreferences(): {
  preferences: Preferences;
  setPreference: typeof setPreference;
} {
  const preferences = useSyncExternalStore(
    subscribeToPreferences,
    getPreferences,
    getServerPreferences,
  );

  return { preferences, setPreference };
}
