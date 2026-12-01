/**
 * Web store for preferences: `localStorage`, for the same OPFS slot reasons
 * documented in `query-cache-storage.web.ts`.
 *
 * Every access is guarded. Static rendering runs without `window`, and
 * `localStorage` can throw in private browsing or when storage is disabled. A
 * failure here should only mean falling back to defaults.
 */
export const preferencesStorage = {
  getItem: (key: string): string | null => {
    try {
      return typeof window === "undefined"
        ? null
        : window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== "undefined") window.localStorage.setItem(key, value);
    } catch {
      // Not persisted; the in-memory value still applies for this session.
    }
  },
};
