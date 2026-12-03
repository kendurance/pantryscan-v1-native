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
