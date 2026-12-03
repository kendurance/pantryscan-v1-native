import { getPreferences, setPreference } from "@/lib/preferences";

import { getHealth, updateHealth } from "./health";
import {
  deleteAllModelFiles,
  deleteModelFiles,
  downloadModelFiles,
  freeBytes,
  getDownloadSize,
  isModelDownloaded,
  modelBytesOnDisk,
  totalModelBytes,
} from "./model-files";
import { SmartDateModels } from "./models";
import type { SmartDateModelId } from "./types";

/**
 * Everything about model files that the UI shows and drives: status per
 * model, downloads, deleting, and switching models (D3). React reads it
 * through `useSmartDateModels`; this module holds the logic so it can be
 * tested without rendering.
 */

export type ModelStatus =
  /** Not looked at yet (before the first `refreshModels`). */
  | { kind: "checking" }
  | { kind: "not-downloaded" }
  /** `progress` is in [0, 1]. */
  | { kind: "downloading"; progress: number }
  | { kind: "ready"; bytes: number };

export type ModelState = {
  statuses: Record<SmartDateModelId, ModelStatus>;
  /** Everything in the model folder, half-finished downloads included. */
  totalBytesOnDisk: number;
  /** A switch waiting for its test, then commit or rollback (D3). */
  pendingSwitch: { from: SmartDateModelId; to: SmartDateModelId } | null;
};

export type DownloadOutcome =
  | { kind: "done" }
  | { kind: "cancelled" }
  | { kind: "failed"; message: string };

export type SpaceCheck = {
  ok: boolean;
  /** Bytes still to download, plus headroom. */
  neededBytes: number;
  /** null when the system does not say; the check then passes. */
  freeBytes: number | null;
};

export type SwitchOutcome =
  /** `to` is on disk next to the old model: run the test, then commit or roll back. */
  | { kind: "downloaded" }
  | { kind: "same-model" }
  | ({ kind: "no-space" } & Omit<SpaceCheck, "ok">)
  | { kind: "cancelled" }
  | { kind: "failed"; message: string };

const ModelIds = Object.keys(SmartDateModels) as SmartDateModelId[];

/**
 * Left free after a download, so a model never fills the phone to the last
 * byte (the pantry database and photos still need room).
 */
export const HeadroomBytes = 300 * 1024 ** 2;

function initialState(): ModelState {
  return {
    statuses: {
      standard: { kind: "checking" },
      enhanced: { kind: "checking" },
    },
    totalBytesOnDisk: 0,
    pendingSwitch: getHealth().pendingSwitch,
  };
}

let state: ModelState | null = null;
const listeners = new Set<() => void>();
const active = new Map<
  SmartDateModelId,
  { controller: AbortController; promise: Promise<DownloadOutcome> }
>();

export function getModelState(): ModelState {
  state ??= initialState();
  return state;
}

const ServerState: ModelState = {
  statuses: { standard: { kind: "checking" }, enhanced: { kind: "checking" } },
  totalBytesOnDisk: 0,
  pendingSwitch: null,
};

/** For the static web render, which must not read storage. */
export function getServerModelState(): ModelState {
  return ServerState;
}

export function subscribeToModels(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Replaces the snapshot (a new object, as useSyncExternalStore needs). */
function update(changes: Partial<ModelState>) {
  state = { ...getModelState(), ...changes };
  listeners.forEach((listener) => listener());
}

function setStatus(id: SmartDateModelId, status: ModelStatus) {
  update({ statuses: { ...getModelState().statuses, [id]: status } });
}

/** Re-reads what is on disk. A model that is downloading keeps its progress. */
export async function refreshModels(): Promise<void> {
  const found = await Promise.all(
    ModelIds.map(async (id): Promise<ModelStatus> => {
      if (!(await isModelDownloaded(id))) return { kind: "not-downloaded" };
      return { kind: "ready", bytes: await modelBytesOnDisk(id) };
    }),
  );
  const totalBytesOnDisk = await totalModelBytes();

  const statuses = { ...getModelState().statuses };
  ModelIds.forEach((id, i) => {
    if (!active.has(id)) statuses[id] = found[i];
  });
  update({
    statuses,
    totalBytesOnDisk,
    pendingSwitch: getHealth().pendingSwitch,
  });
}

/** The exact download size, falling back to the registry's rough one. */
async function expectedBytes(id: SmartDateModelId): Promise<number> {
  return (await getDownloadSize(id)) ?? SmartDateModels[id].approxBytes;
}

/**
 * Whether the model fits in the free space, with headroom. Bytes already on
 * disk (a half-finished download resumes) are not counted again.
 */
export async function checkSpace(id: SmartDateModelId): Promise<SpaceCheck> {
  const [total, onDisk, free] = await Promise.all([
    expectedBytes(id),
    modelBytesOnDisk(id),
    freeBytes(),
  ]);
  const neededBytes = Math.max(0, total - onDisk) + HeadroomBytes;
  return {
    ok: free === null || free >= neededBytes,
    neededBytes,
    freeBytes: free,
  };
}

/**
 * Downloads a model. The caller must have the user's consent (D2). Calling
 * it again for a model already downloading joins that download.
 */
export function downloadModel(id: SmartDateModelId): Promise<DownloadOutcome> {
  const running = active.get(id);
  if (running) return running.promise;

  const controller = new AbortController();
  let shown = 0;
  setStatus(id, { kind: "downloading", progress: 0 });

  const promise = (async (): Promise<DownloadOutcome> => {
    try {
      await downloadModelFiles(id, {
        signal: controller.signal,
        onProgress: (progress) => {
          // Whole percents only: the library reports far more often.
          const percent = Math.floor(progress * 100) / 100;
          if (percent <= shown) return;
          shown = percent;
          setStatus(id, { kind: "downloading", progress: percent });
        },
      });
      return { kind: "done" };
    } catch (error) {
      if (controller.signal.aborted) return { kind: "cancelled" };
      return {
        kind: "failed",
        message: error instanceof Error ? error.message : String(error),
      };
    } finally {
      active.delete(id);
      await refreshModels();
    }
  })();

  active.set(id, { controller, promise });
  return promise;
}

/**
 * Stops a download (or every download, with no id) and waits for it to wind
 * down. The bytes so far stay on disk, so the next download resumes.
 */
export async function cancelDownload(id?: SmartDateModelId): Promise<void> {
  const ids = id ? [id] : [...active.keys()];
  await Promise.all(
    ids.map((each) => {
      const running = active.get(each);
      if (!running) return;
      running.controller.abort();
      return running.promise;
    }),
  );
}

/** Deletes one model, stopping its download first. */
export async function deleteModel(id: SmartDateModelId): Promise<void> {
  await cancelDownload(id);
  await deleteModelFiles(id);
  await refreshModels();
}

/**
 * Deletes every model ("Delete all models" in Settings). The feature stays
 * on and asks to download again on next use. A switch in progress is
 * abandoned, since both its sides are gone.
 */
export async function deleteAll(): Promise<void> {
  await cancelDownload();
  await deleteAllModelFiles();
  updateHealth({ pendingSwitch: null });
  await refreshModels();
}

/**
 * Starts switching to `to` (D3): checks free space for it, records the
 * switch, and downloads it next to the current model. Then the caller runs
 * the test (Phase 5) and calls `commitSwitch` or `rollbackSwitch`. A failed
 * or cancelled download rolls back here, leaving the current model and the
 * preference as they were.
 */
export async function beginSwitch(
  to: SmartDateModelId,
): Promise<SwitchOutcome> {
  // A leftover switch that is not this one is settled first, the same way
  // as at launch, so it can never delete the model in use.
  const pending = getHealth().pendingSwitch;
  const resuming =
    pending?.to === to && pending.from === getPreferences().smartDateModel;
  if (pending && !resuming) await recoverSwitch();

  const from = getPreferences().smartDateModel;
  if (to === from) return { kind: "same-model" };

  const space = await checkSpace(to);
  if (!space.ok) {
    return {
      kind: "no-space",
      neededBytes: space.neededBytes,
      freeBytes: space.freeBytes,
    };
  }

  // Recorded before the first byte, so a kill mid-download is cleaned up.
  updateHealth({ pendingSwitch: { from, to } });
  update({ pendingSwitch: { from, to } });

  const outcome = await downloadModel(to);
  if (outcome.kind !== "done") {
    await rollbackSwitch();
    return outcome;
  }
  return { kind: "downloaded" };
}

/**
 * Finishes a switch: the preference moves to the new model first, then the
 * old model is deleted. In that order, a kill in between leaves the app on a
 * working model, and `recoverSwitch` deletes the old one on next launch.
 * Returns false, changing nothing, when there is no switch or the new model
 * is not fully downloaded.
 */
export async function commitSwitch(): Promise<boolean> {
  const pending = getHealth().pendingSwitch;
  if (!pending || !(await isModelDownloaded(pending.to))) return false;

  setPreference("smartDateModel", pending.to);
  await finishCommit(pending.from);
  return true;
}

async function finishCommit(from: SmartDateModelId) {
  await cancelDownload(from);
  await deleteModelFiles(from);
  // The step-down counter is per model (D6).
  updateHealth({ pendingSwitch: null, consecutiveUnfinished: 0 });
  await refreshModels();
}

/** Abandons a switch: deletes the new model and keeps the current one. */
export async function rollbackSwitch(): Promise<void> {
  const pending = getHealth().pendingSwitch;
  if (!pending) return;

  await cancelDownload(pending.to);
  await deleteModelFiles(pending.to);
  updateHealth({ pendingSwitch: null });
  await refreshModels();
}

/**
 * Run once at launch. A switch still recorded means the app was killed
 * mid-switch: if the preference already moved, the commit is finished;
 * otherwise the switch is rolled back (its test never passed).
 */
export async function recoverSwitch(): Promise<
  "none" | "committed" | "rolled-back"
> {
  const pending = getHealth().pendingSwitch;
  if (!pending) return "none";

  if (getPreferences().smartDateModel === pending.to) {
    await finishCommit(pending.from);
    return "committed";
  }
  await rollbackSwitch();
  return "rolled-back";
}

/** Test-only: forget the snapshot and any downloads. */
export function resetModelStoreForTests(): void {
  state = null;
  listeners.clear();
  active.clear();
}
