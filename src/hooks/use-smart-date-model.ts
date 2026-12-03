import { useEffect, useSyncExternalStore } from "react";

import { getDownloadSize } from "@/lib/expiry-reader/model-files";
import {
  cancelDownload,
  checkSpace,
  deleteAll,
  deleteModel,
  downloadModel,
  getModelState,
  getServerModelState,
  refreshModels,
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
};

/**
 * Everything the UI needs about the model's files: its status (checking,
 * not downloaded, downloading with progress, ready with size), the total on
 * disk, and the actions. Re-reads the disk when a screen
 * using it mounts, so sizes are current.
 */
export function useSmartDateModel(): ModelState & typeof actions {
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
