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
import { SmartDateModel } from "./models";

/**
 * Everything about the model's files that the UI shows and drives: status,
 * download, and deleting. React reads it through `useSmartDateModel`; this
 * module holds the logic so it can be tested without rendering.
 */

export type ModelStatus =
  /** Not looked at yet (before the first `refreshModels`). */
  | { kind: "checking" }
  | { kind: "not-downloaded" }
  /** `progress` is in [0, 1]. */
  | { kind: "downloading"; progress: number }
  | { kind: "ready"; bytes: number };

export type ModelState = {
  status: ModelStatus;
  /** Everything in the model folder, half-finished downloads included. */
  totalBytesOnDisk: number;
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

/**
 * Left free after a download, so a model never fills the phone to the last
 * byte (the pantry database and photos still need room).
 */
export const HeadroomBytes = 300 * 1024 ** 2;

const InitialState: ModelState = {
  status: { kind: "checking" },
  totalBytesOnDisk: 0,
};

let state: ModelState = InitialState;
const listeners = new Set<() => void>();
let active: {
  controller: AbortController;
  promise: Promise<DownloadOutcome>;
} | null = null;

export function getModelState(): ModelState {
  return state;
}

/** For the static web render, which must not read storage. */
export function getServerModelState(): ModelState {
  return InitialState;
}

export function subscribeToModels(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Replaces the snapshot (a new object, as useSyncExternalStore needs). */
function update(changes: Partial<ModelState>) {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}

/** Re-reads what is on disk. A download in progress keeps its progress. */
export async function refreshModels(): Promise<void> {
  const found: ModelStatus = (await isModelDownloaded())
    ? { kind: "ready", bytes: await modelBytesOnDisk() }
    : { kind: "not-downloaded" };
  const totalBytesOnDisk = await totalModelBytes();
  update({ totalBytesOnDisk, ...(!active && { status: found }) });
}

/**
 * Whether the model fits in the free space, with headroom. Bytes already on
 * disk (a half-finished download resumes) are not counted again. Uses the
 * registry's rough size when the server does not report the real one.
 */
export async function checkSpace(): Promise<SpaceCheck> {
  const [size, onDisk, free] = await Promise.all([
    getDownloadSize(),
    modelBytesOnDisk(),
    freeBytes(),
  ]);
  const total = size ?? SmartDateModel.approxBytes;
  const neededBytes = Math.max(0, total - onDisk) + HeadroomBytes;
  return {
    ok: free === null || free >= neededBytes,
    neededBytes,
    freeBytes: free,
  };
}

/**
 * Downloads the model. The caller must have the user's consent (D2). Calling
 * it again while it downloads joins that download.
 */
export function downloadModel(): Promise<DownloadOutcome> {
  if (active) return active.promise;

  const controller = new AbortController();
  let shown = 0;
  update({ status: { kind: "downloading", progress: 0 } });

  const promise = (async (): Promise<DownloadOutcome> => {
    try {
      await downloadModelFiles({
        signal: controller.signal,
        onProgress: (progress) => {
          // Whole percents only: the library reports far more often.
          const percent = Math.floor(progress * 100) / 100;
          if (percent <= shown) return;
          shown = percent;
          update({ status: { kind: "downloading", progress: percent } });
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
      active = null;
      await refreshModels();
    }
  })();

  active = { controller, promise };
  return promise;
}

/**
 * Stops the download, if one runs, and waits for it to wind down. The bytes
 * so far stay on disk, so the next download resumes.
 */
export async function cancelDownload(): Promise<void> {
  if (!active) return;
  active.controller.abort();
  await active.promise;
}

/** Deletes the model, stopping its download first. */
export async function deleteModel(): Promise<void> {
  await cancelDownload();
  await deleteModelFiles();
  await refreshModels();
}

/**
 * Deletes everything in the model folder ("Delete all models" in Settings),
 * including files left by older development builds. The feature stays on
 * and asks to download again on next use.
 */
export async function deleteAll(): Promise<void> {
  await cancelDownload();
  await deleteAllModelFiles();
  await refreshModels();
}

/** Test-only: forget the snapshot and any download. */
export function resetModelStoreForTests(): void {
  state = InitialState;
  listeners.clear();
  active = null;
}
