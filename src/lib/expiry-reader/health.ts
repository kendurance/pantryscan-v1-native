import { preferencesStorage } from "@/lib/preferences-storage";

import type { SmartDateModelId } from "./types";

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
  inFlight: { modelId: SmartDateModelId; startedAt: number } | null;
  /** Unfinished foreground reads in a row on the current model (D6). */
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
  /** Results of the Phase 5 test button, per model. */
  testRuns: Partial<Record<SmartDateModelId, { ms: number; ok: boolean }>>;
  /**
   * A model switch that has started but not been committed or rolled back
   * (D3). Still set on launch means the app was killed mid-switch, and the
   * half-finished side gets cleaned up.
   */
  pendingSwitch: { from: SmartDateModelId; to: SmartDateModelId } | null;
};

/** Why smart date reading changed by itself (D6). */
export type SmartDateNotice =
  | "stepped-down"
  | "turned-off"
  /** The app died testing a new model mid-switch; the switch rolled back. */
  | "test-crashed";

export const DefaultHealth: SmartDateHealth = {
  inFlight: null,
  consecutiveUnfinished: 0,
  consecutiveSlow: 0,
  notice: null,
  lastLoadMs: null,
  lastReadMs: null,
  testRuns: {},
  pendingSwitch: null,
};

const StorageKey = "smart-date-health";
/** Bump when the stored shape changes incompatibly, as for preferences. */
const StorageVersion = 1;

const ModelIds: readonly SmartDateModelId[] = ["standard", "enhanced"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isModelId(value: unknown): value is SmartDateModelId {
  return ModelIds.includes(value as SmartDateModelId);
}

function isNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isNotice(value: unknown): value is SmartDateNotice {
  return (
    value === "stepped-down" ||
    value === "turned-off" ||
    value === "test-crashed"
  );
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
  } = stored;
  const testRuns: SmartDateHealth["testRuns"] = {};
  if (isObject(stored.testRuns)) {
    for (const id of ModelIds) {
      const run = stored.testRuns[id];
      if (
        isObject(run) &&
        isNonNegative(run.ms) &&
        typeof run.ok === "boolean"
      ) {
        testRuns[id] = { ms: run.ms, ok: run.ok };
      }
    }
  }
  const pending = stored.pendingSwitch;

  return {
    inFlight:
      isObject(inFlight) &&
      isModelId(inFlight.modelId) &&
      isNonNegative(inFlight.startedAt)
        ? { modelId: inFlight.modelId, startedAt: inFlight.startedAt }
        : null,
    consecutiveUnfinished: isCount(consecutiveUnfinished)
      ? consecutiveUnfinished
      : 0,
    consecutiveSlow: isCount(consecutiveSlow) ? consecutiveSlow : 0,
    notice: isNotice(notice) ? notice : null,
    lastLoadMs: isNonNegative(lastLoadMs) ? lastLoadMs : null,
    lastReadMs: isNonNegative(lastReadMs) ? lastReadMs : null,
    testRuns,
    pendingSwitch:
      isObject(pending) &&
      isModelId(pending.from) &&
      isModelId(pending.to) &&
      pending.from !== pending.to
        ? { from: pending.from, to: pending.to }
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
