import type { SmartDateModelId } from "./types";

/*
 * Web stand-in for model-files.ts: smart date reading is never offered on
 * the web (D9), so no model is ever on disk here, and the native AI library
 * stays out of the web bundle.
 */

export function modelConfig(_id: SmartDateModelId): never {
  throw new Error("On-device models are not available on the web.");
}

export async function isModelDownloaded(
  _id: SmartDateModelId,
): Promise<boolean> {
  return false;
}

export async function modelBytesOnDisk(_id: SmartDateModelId): Promise<number> {
  return 0;
}

export async function deleteModelFiles(_id: SmartDateModelId): Promise<void> {}

export async function deleteAllModelFiles(): Promise<void> {}

export async function totalModelBytes(): Promise<number> {
  return 0;
}

export async function freeBytes(): Promise<number | null> {
  return null;
}

export async function getDownloadSize(
  _id: SmartDateModelId,
): Promise<number | null> {
  return null;
}

export async function downloadModelFiles(
  _id: SmartDateModelId,
  _options: { onProgress?: (progress: number) => void; signal?: AbortSignal },
): Promise<void> {
  throw new Error("On-device models are not available on the web.");
}
