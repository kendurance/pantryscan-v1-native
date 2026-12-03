import { Platform } from "react-native";
import RNBlobUtil from "react-native-blob-util";
import { download, models, type LLMModel } from "react-native-executorch";

import { cachedFileName } from "./model-cache-path";
import type { SmartDateModelId } from "./types";

/**
 * The library's model build for each tier. Always the CPU (XNNPACK) build:
 * on Android, `DEFAULT` picks Vulkan, whose output was gibberish on both the
 * emulator and a Pixel 11 in Phase 0.
 */
const Configs: Record<SmartDateModelId, LLMModel> = {
  standard: models.llm.LFM2_5_VL_450M.XNNPACK_8DA4W,
  enhanced: models.llm.LFM2_5_VL_1_6B.XNNPACK_8DA4W,
};

const ModelIds = Object.keys(Configs) as SmartDateModelId[];

/** How long a size lookup may take before the size counts as unknown. */
const SizeLookupTimeoutMs = 15_000;

export function modelConfig(id: SmartDateModelId): LLMModel {
  return Configs[id];
}

/**
 * The library's cache folder, as its fetcher computes it: the app's external
 * files folder on Android (still private to the app, deleted on uninstall),
 * Documents on iOS.
 */
function cacheFolder(): string {
  const { dirs } = RNBlobUtil.fs;
  const base =
    Platform.OS === "android"
      ? dirs.SDCardDir || dirs.DocumentDir
      : dirs.DocumentDir;
  return `${base}/react-native-executorch`;
}

/** The files a model needs: the weights, the tokenizer, and its config. */
function remoteUrls(id: SmartDateModelId): string[] {
  const { modelPath, tokenizerPath, tokenizerConfigPath } = Configs[id];
  return [modelPath, tokenizerPath, tokenizerConfigPath];
}

/**
 * A model's files on disk: each finished file, and the `.partial` file the
 * library stages a download in until it is complete.
 */
function localPaths(
  id: SmartDateModelId,
): { final: string; partial: string }[] {
  const folder = cacheFolder();
  return remoteUrls(id).map((url) => {
    const final = `${folder}/${cachedFileName(url)}`;
    return { final, partial: `${final}.partial` };
  });
}

/** Size in bytes, 0 when the file does not exist. */
async function sizeOf(path: string): Promise<number> {
  try {
    if (!(await RNBlobUtil.fs.exists(path))) return 0;
    return (await RNBlobUtil.fs.stat(path)).size;
  } catch {
    return 0;
  }
}

async function unlinkQuietly(path: string): Promise<void> {
  try {
    if (await RNBlobUtil.fs.exists(path)) await RNBlobUtil.fs.unlink(path);
  } catch {
    // Already gone: nothing to do.
  }
}

/**
 * Whether every file of the model is fully downloaded. The library writes a
 * download to a `.partial` file and renames it when complete, so a file under
 * its final name is whole.
 *
 * Checked before every read, because the library's `download()` would quietly
 * start fetching a missing file, and nothing may download without the user's
 * consent (D2).
 */
export async function isModelDownloaded(
  id: SmartDateModelId,
): Promise<boolean> {
  const present = await Promise.all(
    localPaths(id).map(({ final }) => RNBlobUtil.fs.exists(final)),
  );
  return present.every(Boolean);
}

/** Bytes the model takes on disk, half-finished downloads included. */
export async function modelBytesOnDisk(id: SmartDateModelId): Promise<number> {
  const sizes = await Promise.all(
    localPaths(id).flatMap(({ final, partial }) => [
      sizeOf(final),
      sizeOf(partial),
    ]),
  );
  return sizes.reduce((sum, size) => sum + size, 0);
}

/**
 * Deletes a model's files, half-finished downloads included. A file the
 * other model also uses is kept (none is shared in 0.11, but a library update
 * could change that).
 */
export async function deleteModelFiles(id: SmartDateModelId): Promise<void> {
  const others = new Set(
    ModelIds.filter((other) => other !== id).flatMap((other) =>
      localPaths(other).map(({ final }) => final),
    ),
  );
  await Promise.all(
    localPaths(id)
      .filter(({ final }) => !others.has(final))
      .flatMap(({ final, partial }) => [
        unlinkQuietly(final),
        unlinkQuietly(partial),
      ]),
  );
}

/**
 * Deletes the library's whole cache folder: every model, finished or not,
 * including any left behind by an older app version under other names.
 */
export async function deleteAllModelFiles(): Promise<void> {
  await unlinkQuietly(cacheFolder());
}

/** Bytes used by everything in the library's cache folder. */
export async function totalModelBytes(): Promise<number> {
  try {
    const folder = cacheFolder();
    if (!(await RNBlobUtil.fs.isDir(folder))) return 0;
    const entries = await RNBlobUtil.fs.ls(folder, { stats: true });
    return entries
      .filter((entry) => entry.type === "file")
      .reduce((sum, entry) => sum + entry.size, 0);
  } catch {
    return 0;
  }
}

/**
 * Free bytes where models are stored, or null when the system does not say.
 * On Android that is the external files folder's volume.
 */
export async function freeBytes(): Promise<number | null> {
  try {
    const space = await RNBlobUtil.fs.df();
    const free =
      Platform.OS === "android"
        ? (space.external_free ?? space.free)
        : space.free;
    return Number.isFinite(free) ? free : null;
  } catch {
    return null;
  }
}

/**
 * The model's full download size in bytes, or null when the server does not
 * say. The library has no size API in 0.11, so this asks the server the way
 * the library does internally: a `HEAD` per file, reading `x-linked-size`
 * (Hugging Face's size of the real file behind its CDN redirect), else
 * `content-length`.
 */
export async function getDownloadSize(
  id: SmartDateModelId,
): Promise<number | null> {
  const sizes = await Promise.all(remoteUrls(id).map(remoteSize));
  return sizes.every((size) => size > 0)
    ? sizes.reduce((sum, size) => sum + size, 0)
    : null;
}

async function remoteSize(url: string): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SizeLookupTimeoutMs);
  try {
    const response = await fetch(url, {
      method: "HEAD",
      signal: controller.signal,
    });
    if (!response.ok) return 0;
    const size = Number(
      response.headers.get("x-linked-size") ??
        response.headers.get("content-length"),
    );
    return Number.isFinite(size) && size > 0 ? size : 0;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Downloads the model's files, reporting progress in [0, 1]. Aborting keeps
 * the bytes fetched so far, and the next download resumes from them. Rejects
 * on failure, and on abort.
 *
 * The only place in the app that downloads a model; callers must have the
 * user's consent first (D2).
 */
export async function downloadModelFiles(
  id: SmartDateModelId,
  options: { onProgress?: (progress: number) => void; signal?: AbortSignal },
): Promise<void> {
  await download(Configs[id], options);
}
