/**
 * Global Jest setup.
 *
 * Every themed component reads preferences (through `useColorScheme`), and the
 * real store is backed by `expo-sqlite`, whose native module does not exist
 * under Jest. An in-memory map stands in for it.
 */
jest.mock("@/lib/preferences-storage", () => {
  const values = new Map<string, string>();
  return {
    preferencesStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      /** Test-only: start from an empty store. */
      clear: () => values.clear(),
    },
  };
});
