/**
 * The one place `expo-notifications` is imported. It stays a dynamic import so
 * the module is never evaluated on Android Expo Go (see `notifications.ts`),
 * and it lives in its own file so tests can mock it: Jest cannot run dynamic
 * imports without experimental flags.
 */
export function importNotifications() {
  return import("expo-notifications");
}
