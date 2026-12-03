import { Platform } from "react-native";
import RNBlobUtil from "react-native-blob-util";
import { models, type LLMModel } from "react-native-executorch";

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
  const folder = cacheFolder();
  const present = await Promise.all(
    remoteUrls(id).map((url) =>
      RNBlobUtil.fs.exists(`${folder}/${cachedFileName(url)}`),
    ),
  );
  return present.every(Boolean);
}
