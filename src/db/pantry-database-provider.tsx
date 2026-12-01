import { SQLiteProvider } from "expo-sqlite";
import { useSyncExternalStore, type ReactNode } from "react";

import { migrate } from "@/db/schema";

/** Hydration state never changes after mount, so no subscriber is needed. */
function subscribe() {
  return () => {};
}

const getIsHydrated = () => true;
const getIsHydratedOnServer = () => false;

/**
 * False while prerendering on the server, true once running on the client.
 *
 * This has to be resolved per-render rather than as a module-level
 * `typeof window` constant: on web the module is first evaluated during the
 * static prerender, so a constant would be baked in as "server" and never
 * re-evaluate in the browser.
 */
function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    getIsHydrated,
    getIsHydratedOnServer,
  );
}

/**
 * Opens the pantry database and runs migrations before rendering `children`.
 *
 * Nothing renders during the static web prerender. The database only exists
 * in the browser (`SQLiteProvider` opens it in an effect, and effects don't
 * run on the server), so any screen under it that calls `useSQLiteContext`
 * would throw, as would native-only hooks such as `expo-audio`'s, failing the
 * whole export. The exported HTML is therefore an empty shell, and the app
 * renders once the client hydrates: the server and hydration renders both
 * produce nothing, so they match.
 */
export function PantryDatabaseProvider({ children }: { children: ReactNode }) {
  const isHydrated = useIsHydrated();

  if (!isHydrated) return null;

  return (
    <SQLiteProvider databaseName="pantry.db" onInit={migrate}>
      {children}
    </SQLiteProvider>
  );
}
