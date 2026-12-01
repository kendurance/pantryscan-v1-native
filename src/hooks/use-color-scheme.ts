import { useColorScheme as useSystemColorScheme } from "react-native";

import { usePreferences } from "@/hooks/use-preferences";

/**
 * The scheme the app should render in: the saved preference when it is light
 * or dark, otherwise the system scheme.
 *
 * `Appearance.setColorScheme` (see `lib/preferences.ts`) already overrides the
 * system value, but React Native only notifies `useColorScheme` subscribers
 * once the native side reports the change. Reading the preference directly
 * re-renders every screen the moment the setting changes.
 */
export function useColorScheme() {
  const systemScheme = useSystemColorScheme();
  const { preferences } = usePreferences();

  return preferences.theme === "system" ? systemScheme : preferences.theme;
}
