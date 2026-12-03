import { preferencesStorage } from "@/lib/preferences-storage";

/**
 * What the app remembers about smart date reading between launches. Kept
 * apart from the user's preferences because it is app state, not a setting,
 * in a second key of the same synchronous store.
 */
export type SmartDateHealth = {
  /**
   * Set while a read runs (Phase 4's crash sentinel): still set on the next
   * launch means the OS killed the app mid-read.
   */
  inFlight: { startedAt: number } | null;
  /** Unfinished foreground reads in a row (D6). */
  consecutiveUnfinished: number;
  /** Reads in a row that hit a timeout (Phase 4); Settings suggests a change at 3. */
  consecutiveSlow: number;
  /**
   * A step-down (D6) the user has not been told about yet. Shown once at
   * launch, then cleared.
   */
  notice: SmartDateNotice | null;
  /** The most recent read's timings, for Settings and the Labs screen. */
  lastLoadMs: number | null;
  lastReadMs: number | null;
  /** The latest result of the Phase 5 test button. */
  testRun: { ms: number; ok: boolean } | null;
};

/** Why smart date reading changed by itself (D6): it turned itself off. */
export type SmartDateNotice = "turned-off";

export const DefaultHealth: SmartDateHealth = {
  inFlight: null,
  consecutiveUnfinished: 0,
  consecutiveSlow: 0,
  notice: null,
  lastLoadMs: null,
  lastReadMs: null,
  testRun: null,
};

const StorageKey = "smart-date-health";
/**
 * Bump when the stored shape changes incompatibly, as for preferences.
 * Fields that development builds stored and this version no longer has
 * (Phase 6.5) are ignored, so they need no bump.
 */
const StorageVersion = 1;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isNotice(value: unknown): value is SmartDateNotice {
  return value === "turned-off";
}

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && isNonNegative(value);
}

/**
 * Reads the stored record, falling back per field to the default for
 * anything missing or invalid. Never throws.
 */
export function parseHealth(raw: string | null): SmartDateHealth {
  if (!raw) return DefaultHealth;
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return DefaultHealth;
  }
  if (!isObject(stored) || stored.version !== StorageVersion) {
    return DefaultHealth;
  }

  const {
    inFlight,
    consecutiveUnfinished,
    consecutiveSlow,
    notice,
    lastLoadMs,
    lastReadMs,
    testRun,
  } = stored;

  return {
    inFlight:
      isObject(inFlight) && isNonNegative(inFlight.startedAt)
        ? { startedAt: inFlight.startedAt }
        : null,
    consecutiveUnfinished: isCount(consecutiveUnfinished)
      ? consecutiveUnfinished
      : 0,
    consecutiveSlow: isCount(consecutiveSlow) ? consecutiveSlow : 0,
    notice: isNotice(notice) ? notice : null,
    lastLoadMs: isNonNegative(lastLoadMs) ? lastLoadMs : null,
    lastReadMs: isNonNegative(lastReadMs) ? lastReadMs : null,
    testRun:
      isObject(testRun) &&
      isNonNegative(testRun.ms) &&
      typeof testRun.ok === "boolean"
        ? { ms: testRun.ms, ok: testRun.ok }
        : null,
  };
}

export function serializeHealth(health: SmartDateHealth): string {
  return JSON.stringify({ version: StorageVersion, ...health });
}

let current: SmartDateHealth | null = null;

export function getHealth(): SmartDateHealth {
  current ??= parseHealth(preferencesStorage.getItem(StorageKey));
  return current;
}

/** Merges `changes` into the record and saves it at once (synchronously). */
export function updateHealth(changes: Partial<SmartDateHealth>): void {
  current = { ...getHealth(), ...changes };
  preferencesStorage.setItem(StorageKey, serializeHealth(current));
}

/** Test-only: forget the loaded value so the next read hits storage again. */
export function resetHealthForTests(): void {
  current = null;
}
