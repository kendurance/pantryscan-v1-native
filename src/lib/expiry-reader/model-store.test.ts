import { preferencesStorage } from "@/lib/preferences-storage";
import { getPreferences, resetPreferencesForTests } from "@/lib/preferences";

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
  cancelDownload,
  checkSpace,
  deleteAll,
  deleteModel,
  downloadModel,
  getModelState,
  HeadroomBytes,
  refreshModels,
  resetModelStoreForTests,
  subscribeToModels,
} from "./model-store";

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

/** A fake disk: the model's size when fully downloaded, else null. */
let onDisk: number | null;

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
    .mockImplementationOnce(({ onProgress, signal }) => {
      control.progress = (fraction) => onProgress?.(fraction);
      return new Promise<void>((resolve, reject) => {
        control.finish = () => {
          onDisk = 600 * MB;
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

beforeEach(() => {
  jest.clearAllMocks();
  (preferencesStorage as unknown as { clear: () => void }).clear();
  resetPreferencesForTests();
  resetModelStoreForTests();

  onDisk = null;
  jest.mocked(isModelDownloaded).mockImplementation(async () => !!onDisk);
  jest.mocked(modelBytesOnDisk).mockImplementation(async () => onDisk ?? 0);
  jest.mocked(deleteModelFiles).mockImplementation(async () => {
    onDisk = null;
  });
  jest.mocked(deleteAllModelFiles).mockImplementation(async () => {
    onDisk = null;
  });
  jest.mocked(totalModelBytes).mockImplementation(async () => onDisk ?? 0);
  jest.mocked(freeBytes).mockResolvedValue(20 * GB);
  jest.mocked(getDownloadSize).mockResolvedValue(600 * MB);
  jest.mocked(downloadModelFiles).mockImplementation(async () => {
    onDisk = 600 * MB;
  });
});

describe("status", () => {
  it("is checking until the disk has been read", async () => {
    onDisk = 600 * MB;
    expect(getModelState().status).toEqual({ kind: "checking" });

    await refreshModels();

    expect(getModelState()).toEqual({
      status: { kind: "ready", bytes: 600 * MB },
      totalBytesOnDisk: 600 * MB,
    });
  });

  it("is not downloaded when the files are missing", async () => {
    await refreshModels();

    expect(getModelState().status).toEqual({ kind: "not-downloaded" });
  });

  it("shows download progress in whole percents, then ready", async () => {
    const listener = jest.fn();
    subscribeToModels(listener);
    const download = controlledDownload();

    const done = downloadModel();
    download.progress(0.421);
    download.progress(0.4215);

    expect(getModelState().status).toEqual({
      kind: "downloading",
      progress: 0.42,
    });
    // Started at 0, then 42%: the repeat within the same percent is skipped.
    expect(listener).toHaveBeenCalledTimes(2);

    download.finish();
    await expect(done).resolves.toEqual({ kind: "done" });
    expect(getModelState().status).toEqual({ kind: "ready", bytes: 600 * MB });
  });

  it("keeps the progress when the disk is re-read mid-download", async () => {
    const download = controlledDownload();
    const done = downloadModel();
    download.progress(0.5);

    await refreshModels();

    expect(getModelState().status).toEqual({
      kind: "downloading",
      progress: 0.5,
    });
    download.finish();
    await done;
  });

  it("joins a download already running", async () => {
    const download = controlledDownload();
    const first = downloadModel();
    const second = downloadModel();

    expect(second).toBe(first);
    download.finish();
    await first;
    expect(downloadModelFiles).toHaveBeenCalledTimes(1);
  });

  it("reports a cancelled download, keeping its bytes for a resume", async () => {
    controlledDownload();
    const done = downloadModel();

    await cancelDownload();

    await expect(done).resolves.toEqual({ kind: "cancelled" });
    expect(deleteModelFiles).not.toHaveBeenCalled();
    expect(getModelState().status).toEqual({ kind: "not-downloaded" });
  });

  it("reports a failed download with its message", async () => {
    const download = controlledDownload();
    const done = downloadModel();

    download.fail("Network request failed");

    await expect(done).resolves.toEqual({
      kind: "failed",
      message: "Network request failed",
    });
  });
});

describe("checkSpace", () => {
  it("needs the download plus headroom", async () => {
    jest.mocked(freeBytes).mockResolvedValue(800 * MB);

    await expect(checkSpace()).resolves.toEqual({
      ok: false,
      neededBytes: 600 * MB + HeadroomBytes,
      freeBytes: 800 * MB,
    });
  });

  it("does not count bytes a resumed download already has", async () => {
    jest.mocked(modelBytesOnDisk).mockResolvedValue(500 * MB);
    jest.mocked(freeBytes).mockResolvedValue(500 * MB);

    const space = await checkSpace();

    expect(space.neededBytes).toBe(100 * MB + HeadroomBytes);
    expect(space.ok).toBe(true);
  });

  it("falls back to the rough size when the server does not say", async () => {
    jest.mocked(getDownloadSize).mockResolvedValue(null);

    const space = await checkSpace();

    expect(space.neededBytes).toBe(650 * MB + HeadroomBytes);
  });

  it("passes when the system does not report free space", async () => {
    jest.mocked(freeBytes).mockResolvedValue(null);

    await expect(checkSpace()).resolves.toMatchObject({ ok: true });
  });
});

describe("deleting", () => {
  it("deletes the model, stopping its download first", async () => {
    controlledDownload();
    const done = downloadModel();

    await deleteModel();

    await expect(done).resolves.toEqual({ kind: "cancelled" });
    expect(deleteModelFiles).toHaveBeenCalled();
    expect(getModelState().status).toEqual({ kind: "not-downloaded" });
  });

  it("deletes all models and keeps the feature on", async () => {
    onDisk = 600 * MB;
    await refreshModels();

    await deleteAll();

    expect(deleteAllModelFiles).toHaveBeenCalled();
    expect(getModelState()).toEqual({
      status: { kind: "not-downloaded" },
      totalBytesOnDisk: 0,
    });
    expect(getPreferences().smartDateReading).toBe(true);
  });
});
