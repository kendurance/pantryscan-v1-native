import { useEffect, useSyncExternalStore } from "react";

import { getDownloadSize } from "@/lib/expiry-reader/model-files";
import {
  beginSwitch,
  cancelDownload,
  checkSpace,
  commitSwitch,
  deleteAll,
  deleteModel,
  downloadModel,
  getModelState,
  getServerModelState,
  refreshModels,
  rollbackSwitch,
  subscribeToModels,
  type ModelState,
} from "@/lib/expiry-reader/model-store";

const actions = {
  /** The exact download size in bytes, or null when the server does not say. */
  getDownloadSize,
  checkSpace,
  /** Only after the user agreed to the download (D2). */
  download: downloadModel,
  cancelDownload,
  deleteModel,
  deleteAll,
  /** The model switch transaction (D3), driven by Settings (Phase 5). */
  beginSwitch,
  commitSwitch,
  rollbackSwitch,
};

/**
 * Everything the UI needs about model files: status per model (checking,
 * not downloaded, downloading with progress, ready with size), the total on
 * disk, a pending switch, and the actions. Re-reads the disk when a screen
 * using it mounts, so sizes are current.
 */
export function useSmartDateModels(): ModelState & typeof actions {
  const state = useSyncExternalStore(
    subscribeToModels,
    getModelState,
    getServerModelState,
  );

  useEffect(() => {
    void refreshModels();
  }, []);

  return { ...state, ...actions };
}
