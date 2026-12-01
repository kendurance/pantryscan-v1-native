import Storage from "expo-sqlite/kv-store";

/**
 * Synchronous key-value store for preferences.
 *
 * Native uses `expo-sqlite/kv-store`, the same store as the query cache. Its
 * sync API lets the saved theme be read before the first render, so the app
 * never flashes the wrong theme on launch. See `preferences-storage.web.ts`.
 */
export const preferencesStorage = {
  getItem: (key: string): string | null => Storage.getItemSync(key),
  setItem: (key: string, value: string): void => Storage.setItemSync(key, value),
};
