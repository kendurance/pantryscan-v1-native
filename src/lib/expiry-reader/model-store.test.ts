import { preferencesStorage } from "@/lib/preferences-storage";
import {
  getPreferences,
  resetPreferencesForTests,
  setPreference,
} from "@/lib/preferences";

import { getHealth, resetHealthForTests, updateHealth } from "./health";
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
import {
  beginSwitch,
  cancelDownload,
  checkSpace,
  commitSwitch,
  deleteAll,
  downloadModel,
  getModelState,
  HeadroomBytes,
  recoverSwitch,
  refreshModels,
  resetModelStoreForTests,
  rollbackSwitch,
  subscribeToModels,
} from "./model-store";
import type { SmartDateModelId } from "./types";

jest.mock("./model-files", () => ({
  isModelDownloaded: jest.fn(),
  modelBytesOnDisk: jest.fn(),
  deleteModelFiles: jest.fn(),
  deleteAllModelFiles: jest.fn(),
  totalModelBytes: jest.fn(),
  freeBytes: jest.fn(),
  getDownloadSize: jest.fn(),
  downloadModelFiles: jest.fn(),
}));

const MB = 1024 ** 2;
const GB = 1024 ** 3;

/** A fake disk: which models are fully downloaded, and their sizes. */
let onDisk: Map<SmartDateModelId, number>;

type DownloadControl = {
  progress: (fraction: number) => void;
  finish: () => void;
  fail: (message: string) => void;
};

/** Makes the next download wait for the test to finish or fail it. */
function controlledDownload(): DownloadControl {
  const control = {} as DownloadControl;
  jest
    .mocked(downloadModelFiles)
    .mockImplementationOnce((id, { onProgress, signal }) => {
      control.progress = (fraction) => onProgress?.(fraction);
      return new Promise<void>((resolve, reject) => {
        control.finish = () => {
          onDisk.set(id, id === "enhanced" ? 2.4 * GB : 600 * MB);
          resolve();
        };
        control.fail = (message) => reject(new Error(message));
        signal?.addEventListener("abort", () =>
          reject(new Error("The download was aborted.")),
        );
      });
    });
  return control;
}

/** Lets pending promise callbacks run. */
const flush = () =>
  new Promise<void>((resolve) => setImmediate(() => resolve()));

beforeEach(() => {
  jest.clearAllMocks();
  (preferencesStorage as unknown as { clear: () => void }).clear();
  resetPreferencesForTests();
  resetHealthForTests();
  resetModelStoreForTests();

  onDisk = new Map([["standard", 600 * MB]]);
  jest
    .mocked(isModelDownloaded)
    .mockImplementation(async (id) => onDisk.has(id));
  jest
    .mocked(modelBytesOnDisk)
    .mockImplementation(async (id) => onDisk.get(id) ?? 0);
  jest.mocked(deleteModelFiles).mockImplementation(async (id) => {
    onDisk.delete(id);
  });
  jest.mocked(deleteAllModelFiles).mockImplementation(async () => {
    onDisk.clear();
  });
  jest
    .mocked(totalModelBytes)
    .mockImplementation(async () =>
      [...onDisk.values()].reduce((sum, bytes) => sum + bytes, 0),
    );
  jest.mocked(freeBytes).mockResolvedValue(20 * GB);
  jest.mocked(getDownloadSize).mockResolvedValue(2.4 * GB);
  jest.mocked(downloadModelFiles).mockImplementation(async (id) => {
    onDisk.set(id, 2.4 * GB);
  });
});

describe("status", () => {
  it("is checking until the disk has been read", async () => {
    expect(getModelState().statuses.standard).toEqual({ kind: "checking" });

    await refreshModels();

    expect(getModelState()).toMatchObject({
      statuses: {
        standard: { kind: "ready", bytes: 600 * MB },
        enhanced: { kind: "not-downloaded" },
      },
      totalBytesOnDisk: 600 * MB,
    });
  });

  it("shows download progress in whole percents, then ready", async () => {
    const listener = jest.fn();
    subscribeToModels(listener);
    const download = controlledDownload();

    const done = downloadModel("enhanced");
    download.progress(0.421);
    download.progress(0.4215);

    expect(getModelState().statuses.enhanced).toEqual({
      kind: "downloading",
      progress: 0.42,
    });
    // Started at 0, then 42%: the repeat within the same percent is skipped.
    expect(listener).toHaveBeenCalledTimes(2);

    download.finish();
    await expect(done).resolves.toEqual({ kind: "done" });
    expect(getModelState().statuses.enhanced).toEqual({
      kind: "ready",
      bytes: 2.4 * GB,
    });
  });

  it("joins a download already running for the same model", async () => {
    const download = controlledDownload();
    const first = downloadModel("enhanced");
    const second = downloadModel("enhanced");

    expect(second).toBe(first);
    download.finish();
    await first;
    expect(downloadModelFiles).toHaveBeenCalledTimes(1);
  });

  it("reports a cancelled download, keeping its bytes for a resume", async () => {
    controlledDownload();
    const done = downloadModel("enhanced");

    await cancelDownload("enhanced");

    await expect(done).resolves.toEqual({ kind: "cancelled" });
    expect(deleteModelFiles).not.toHaveBeenCalled();
    expect(getModelState().statuses.enhanced).toEqual({
      kind: "not-downloaded",
    });
  });

  it("reports a failed download with its message", async () => {
    const download = controlledDownload();
    const done = downloadModel("enhanced");

    download.fail("Network request failed");

    await expect(done).resolves.toEqual({
      kind: "failed",
      message: "Network request failed",
    });
  });
});

describe("checkSpace", () => {
  it("needs the download plus headroom", async () => {
    jest.mocked(freeBytes).mockResolvedValue(2 * GB);

    await expect(checkSpace("enhanced")).resolves.toEqual({
      ok: false,
      neededBytes: 2.4 * GB + HeadroomBytes,
      freeBytes: 2 * GB,
    });
  });

  it("does not count bytes a resumed download already has", async () => {
    jest.mocked(modelBytesOnDisk).mockResolvedValue(2 * GB);
    jest.mocked(freeBytes).mockResolvedValue(1 * GB);

    const space = await checkSpace("enhanced");

    expect(space.neededBytes).toBeCloseTo(0.4 * GB + HeadroomBytes, 0);
    expect(space.ok).toBe(true);
  });

  it("falls back to the rough size when the server does not say", async () => {
    jest.mocked(getDownloadSize).mockResolvedValue(null);

    const space = await checkSpace("enhanced");

    expect(space.neededBytes).toBe(2.5 * GB + HeadroomBytes);
  });

  it("passes when the system does not report free space", async () => {
    jest.mocked(freeBytes).mockResolvedValue(null);

    await expect(checkSpace("enhanced")).resolves.toMatchObject({ ok: true });
  });
});

describe("switching models (D3)", () => {
  it("downloads the new model next to the old one, changing nothing else", async () => {
    await expect(beginSwitch("enhanced")).resolves.toEqual({
      kind: "downloaded",
    });

    expect(onDisk.has("standard")).toBe(true);
    expect(onDisk.has("enhanced")).toBe(true);
    expect(getPreferences().smartDateModel).toBe("standard");
    expect(getHealth().pendingSwitch).toEqual({
      from: "standard",
      to: "enhanced",
    });
    expect(getModelState().pendingSwitch).toEqual({
      from: "standard",
      to: "enhanced",
    });
  });

  it("deletes the old model only on commit, after moving the preference", async () => {
    updateHealth({ consecutiveUnfinished: 1 });
    await beginSwitch("enhanced");
    jest.mocked(deleteModelFiles).mockImplementation(async (id) => {
      // The preference has already moved when the old model goes.
      expect(getPreferences().smartDateModel).toBe("enhanced");
      onDisk.delete(id);
    });

    await expect(commitSwitch()).resolves.toBe(true);

    expect(getPreferences().smartDateModel).toBe("enhanced");
    expect(onDisk.has("standard")).toBe(false);
    expect(onDisk.has("enhanced")).toBe(true);
    expect(getHealth()).toMatchObject({
      pendingSwitch: null,
      consecutiveUnfinished: 0,
    });
  });

  it("keeps the old model and preference on rollback", async () => {
    await beginSwitch("enhanced");

    await rollbackSwitch();

    expect(getPreferences().smartDateModel).toBe("standard");
    expect(onDisk.has("standard")).toBe(true);
    expect(onDisk.has("enhanced")).toBe(false);
    expect(getHealth().pendingSwitch).toBeNull();
  });

  it("keeps the old model when the new download fails", async () => {
    const download = controlledDownload();
    const switching = beginSwitch("enhanced");
    await flush();

    download.fail("Network request failed");

    await expect(switching).resolves.toEqual({
      kind: "failed",
      message: "Network request failed",
    });
    expect(getPreferences().smartDateModel).toBe("standard");
    expect(onDisk.has("standard")).toBe(true);
    expect(deleteModelFiles).toHaveBeenCalledWith("enhanced");
    expect(deleteModelFiles).not.toHaveBeenCalledWith("standard");
    expect(getHealth().pendingSwitch).toBeNull();
  });

  it("keeps the old model when the new download is cancelled", async () => {
    controlledDownload();
    const switching = beginSwitch("enhanced");
    await flush();

    await cancelDownload();

    await expect(switching).resolves.toEqual({ kind: "cancelled" });
    expect(onDisk.has("standard")).toBe(true);
    expect(getHealth().pendingSwitch).toBeNull();
  });

  it("does not start without room for the new model", async () => {
    jest.mocked(freeBytes).mockResolvedValue(1 * GB);

    await expect(beginSwitch("enhanced")).resolves.toMatchObject({
      kind: "no-space",
      freeBytes: 1 * GB,
    });
    expect(downloadModelFiles).not.toHaveBeenCalled();
    expect(getHealth().pendingSwitch).toBeNull();
  });

  it("does nothing for the model already in use", async () => {
    await expect(beginSwitch("standard")).resolves.toEqual({
      kind: "same-model",
    });
    expect(downloadModelFiles).not.toHaveBeenCalled();
  });

  it("will not commit before the new model is fully downloaded", async () => {
    updateHealth({ pendingSwitch: { from: "standard", to: "enhanced" } });

    await expect(commitSwitch()).resolves.toBe(false);

    expect(getPreferences().smartDateModel).toBe("standard");
    expect(onDisk.has("standard")).toBe(true);
  });

  it("settles a leftover switch first, never deleting the model in use", async () => {
    // Killed after the preference moved to Enhanced, before Standard was
    // deleted; now the user switches back to Standard.
    onDisk.set("enhanced", 2.4 * GB);
    updateHealth({ pendingSwitch: { from: "standard", to: "enhanced" } });
    setPreference("smartDateModel", "enhanced");

    await expect(beginSwitch("standard")).resolves.toEqual({
      kind: "downloaded",
    });

    expect(deleteModelFiles).not.toHaveBeenCalledWith("enhanced");
    expect(onDisk.has("enhanced")).toBe(true);
    expect(getHealth().pendingSwitch).toEqual({
      from: "enhanced",
      to: "standard",
    });
  });

  it("resumes the same switch without rolling it back", async () => {
    updateHealth({ pendingSwitch: { from: "standard", to: "enhanced" } });

    await expect(beginSwitch("enhanced")).resolves.toEqual({
      kind: "downloaded",
    });
    expect(deleteModelFiles).not.toHaveBeenCalled();
  });
});

describe("recovery after a mid-switch kill", () => {
  it("rolls back when the app died before the commit", async () => {
    onDisk.set("enhanced", 1 * GB);
    updateHealth({ pendingSwitch: { from: "standard", to: "enhanced" } });

    await expect(recoverSwitch()).resolves.toBe("rolled-back");

    expect(getPreferences().smartDateModel).toBe("standard");
    expect(onDisk.has("standard")).toBe(true);
    expect(onDisk.has("enhanced")).toBe(false);
    expect(getHealth().pendingSwitch).toBeNull();
  });

  it("finishes the commit when the preference had already moved", async () => {
    onDisk.set("enhanced", 2.4 * GB);
    updateHealth({ pendingSwitch: { from: "standard", to: "enhanced" } });
    setPreference("smartDateModel", "enhanced");

    await expect(recoverSwitch()).resolves.toBe("committed");

    expect(onDisk.has("standard")).toBe(false);
    expect(onDisk.has("enhanced")).toBe(true);
    expect(getHealth().pendingSwitch).toBeNull();
  });

  it("does nothing when no switch was in progress", async () => {
    await expect(recoverSwitch()).resolves.toBe("none");
    expect(deleteModelFiles).not.toHaveBeenCalled();
  });
});

describe("deleteAll", () => {
  it("stops downloads, deletes every model, and drops a pending switch", async () => {
    controlledDownload();
    const switching = beginSwitch("enhanced");
    await flush();

    await deleteAll();

    await expect(switching).resolves.toEqual({ kind: "cancelled" });
    expect(onDisk.size).toBe(0);
    expect(getHealth().pendingSwitch).toBeNull();
    expect(getModelState()).toMatchObject({
      statuses: {
        standard: { kind: "not-downloaded" },
        enhanced: { kind: "not-downloaded" },
      },
      totalBytesOnDisk: 0,
      pendingSwitch: null,
    });
    // The feature stays on and keeps its model choice.
    expect(getPreferences()).toMatchObject({
      smartDateReading: true,
      smartDateModel: "standard",
    });
  });
});
