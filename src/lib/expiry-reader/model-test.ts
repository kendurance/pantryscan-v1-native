import { Asset } from "expo-asset";
import { File } from "expo-file-system";

import { getHealth, updateHealth } from "./health";
import { DefaultReadTimeoutMs, readExpiryDate } from "./read-expiry-date";
import type { SmartDateModelId } from "./types";

/**
 * "Test on this phone" (Phase 5): reads a bundled photo of a real label with
 * a model and times it, so the user sees how this phone copes before relying
 * on it. The photo is Kips's own (a paprika jar, "BB SEP 07 28").
 */
const SampleLabel = require("@/assets/images/sample-label.jpg");
/** What the sample label says. Far enough ahead to stay in the read window for years. */
export const SampleLabelDate = "2028-09-07";

/**
 * A read slower than this (half the read timeout) means the model is too
 * heavy for this phone to be pleasant: Settings recommends Standard.
 */
export const SlowReadMs = DefaultReadTimeoutMs / 2;

export type ModelTestResult = {
  /** The whole read, loading included, as the user waits for it. */
  ms: number;
  /** The model's reply time alone, for the slowness check. */
  readMs: number | null;
  /** Read the sample's date correctly. */
  ok: boolean;
  /** Too slow to recommend, or failed. */
  slow: boolean;
};

/** Runs the test and saves its result in the health record. */
export async function runModelTest(
  modelId: SmartDateModelId,
): Promise<ModelTestResult> {
  const [asset] = await Asset.loadAsync(SampleLabel);
  const uri = asset.localUri ?? asset.uri;

  const started = Date.now();
  const result = await readExpiryDate(uri, { modelId });
  const ms = Date.now() - started;
  if ("imageUri" in result) deleteQuietly(result.imageUri);

  const ok = result.kind === "found" && result.date === SampleLabelDate;
  const finished = result.kind !== "error";
  const readMs = finished ? getHealth().lastReadMs : null;
  const slow = !finished || (readMs ?? ms) > SlowReadMs;

  updateHealth({
    testRuns: { ...getHealth().testRuns, [modelId]: { ms, ok } },
  });
  return { ms, readMs, ok, slow };
}

function deleteQuietly(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Already gone: nothing to do.
  }
}
