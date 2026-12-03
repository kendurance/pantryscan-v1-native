import RNBlobUtil from "react-native-blob-util";
import { download } from "react-native-executorch";

import { cachedFileName } from "./model-cache-path";
import {
  deleteAllModelFiles,
  deleteModelFiles,
  downloadModelFiles,
  getDownloadSize,
  modelBytesOnDisk,
  modelConfig,
  totalModelBytes,
} from "./model-files";

jest.mock("react-native-blob-util", () => ({
  __esModule: true,
  default: {
    fs: {
      dirs: { DocumentDir: "/docs", SDCardDir: "/external" },
      exists: jest.fn(),
      stat: jest.fn(),
      unlink: jest.fn(),
      isDir: jest.fn(),
      ls: jest.fn(),
      df: jest.fn(),
    },
  },
}));

/*
 * The global mock's registry uses one empty placeholder for every model;
 * these files need real-looking URLs, distinct per model.
 */
jest.mock("react-native-executorch", () => {
  const files = (folder: string) => ({
    XNNPACK_8DA4W: {
      modelPath: `https://example.test/${folder}/model.pte`,
      tokenizerPath: `https://example.test/${folder}/tokenizer.json`,
      tokenizerConfigPath: `https://example.test/${folder}/tokenizer_config.json`,
    },
  });
  return {
    models: {
      llm: {
        LFM2_5_VL_450M: files("vl_450m"),
        LFM2_5_VL_1_6B: files("vl_1_6b"),
      },
    },
    download: jest.fn(),
  };
});

const fs = jest.mocked(RNBlobUtil.fs);

/** Files on the fake disk, by path, with their sizes. */
let files: Map<string, number>;

function pathFor(url: string) {
  // jest-expo runs as iOS, where the library uses Documents.
  return `/docs/react-native-executorch/${cachedFileName(url)}`;
}

beforeEach(() => {
  jest.clearAllMocks();
  files = new Map();
  fs.exists.mockImplementation(async (path) => files.has(path));
  fs.stat.mockImplementation(
    async (path) =>
      ({ size: files.get(path) ?? 0 }) as Awaited<ReturnType<typeof fs.stat>>,
  );
  fs.unlink.mockImplementation(async (path) => {
    files.delete(path);
  });
});

describe("model files", () => {
  const standard = modelConfig("standard");

  it("counts finished files and half-finished downloads", async () => {
    files.set(pathFor(standard.tokenizerPath), 4_000);
    files.set(`${pathFor(standard.modelPath)}.partial`, 300_000);

    await expect(modelBytesOnDisk("standard")).resolves.toBe(304_000);
  });

  it("deletes a model's files and its half-finished downloads", async () => {
    files.set(pathFor(standard.tokenizerPath), 4_000);
    files.set(`${pathFor(standard.modelPath)}.partial`, 300_000);
    files.set("/docs/pantry.db", 1_000);

    await deleteModelFiles("standard");

    expect([...files.keys()]).toEqual(["/docs/pantry.db"]);
  });

  it("deletes the whole cache folder for delete all", async () => {
    files.set("/docs/react-native-executorch", 0);

    await deleteAllModelFiles();

    expect(fs.unlink).toHaveBeenCalledWith("/docs/react-native-executorch");
  });

  it("totals the files in the cache folder", async () => {
    fs.isDir.mockResolvedValue(true);
    fs.ls.mockResolvedValue([
      { size: 600, type: "file" },
      { size: 50, type: "file" },
      { size: 0, type: "directory" },
    ] as Awaited<ReturnType<typeof fs.ls>>);

    await expect(totalModelBytes()).resolves.toBe(650);
  });

  it("totals nothing when the folder does not exist yet", async () => {
    fs.isDir.mockResolvedValue(false);

    await expect(totalModelBytes()).resolves.toBe(0);
  });

  it("downloads through the library with progress and cancellation", async () => {
    jest.mocked(download).mockResolvedValueOnce(standard);
    const onProgress = jest.fn();
    const signal = new AbortController().signal;

    await downloadModelFiles("standard", { onProgress, signal });

    expect(download).toHaveBeenCalledWith(standard, { onProgress, signal });
  });
});

describe("getDownloadSize", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function serve(headers: Record<string, string>[]) {
    let call = 0;
    globalThis.fetch = jest.fn(async () => {
      const values = headers[call++] ?? {};
      return {
        ok: true,
        headers: { get: (name: string) => values[name] ?? null },
      } as unknown as Response;
    });
  }

  it("sums the files, preferring Hugging Face's x-linked-size", async () => {
    serve([
      { "x-linked-size": "600000000", "content-length": "1100" },
      { "content-length": "4000" },
      { "content-length": "500" },
    ]);

    await expect(getDownloadSize("standard")).resolves.toBe(600_004_500);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ method: "HEAD" }),
    );
  });

  it("is unknown when any file's size is", async () => {
    serve([{ "content-length": "600" }, {}, { "content-length": "500" }]);

    await expect(getDownloadSize("standard")).resolves.toBeNull();
  });

  it("is unknown when offline", async () => {
    globalThis.fetch = jest.fn(() =>
      Promise.reject(new Error("Network request failed")),
    );

    await expect(getDownloadSize("standard")).resolves.toBeNull();
  });
});
