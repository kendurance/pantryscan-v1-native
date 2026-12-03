import type { CropFraction } from "./prepare-image";
import type { DateOrder, ReadResult, SmartDateModelId } from "./types";

/*
 * Web stand-in for read-expiry-date.ts: smart date reading is never offered
 * on the web (D9), and this keeps the native AI library out of the web bundle.
 */

export const DefaultLoadTimeoutMs = 30_000;
export const DefaultReadTimeoutMs = 20_000;

export type ReadOptions = {
  modelId: SmartDateModelId;
  crop?: CropFraction;
  signal?: AbortSignal;
  loadTimeoutMs?: number;
  readTimeoutMs?: number;
  dateOrder?: DateOrder;
  today?: Date;
};

export function isReadingExpiryDate(): boolean {
  return false;
}

export async function readExpiryDate(
  _imageUri: string,
  _options: ReadOptions,
): Promise<ReadResult> {
  return { kind: "error", reason: "unavailable" };
}
