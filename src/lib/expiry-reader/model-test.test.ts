import { Asset } from "expo-asset";
import { File } from "expo-file-system";

import { preferencesStorage } from "@/lib/preferences-storage";

import { getHealth, resetHealthForTests, updateHealth } from "./health";
import { runModelTest, SampleLabelDate } from "./model-test";
import { readExpiryDate } from "./read-expiry-date";

jest.mock("expo-asset", () => ({
  Asset: {
    loadAsync: jest.fn(async () => [
      { localUri: "file:///bundle/sample-label.jpg", uri: "asset:/sample" },
    ]),
  },
}));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));
jest.mock("./read-expiry-date", () => ({
  DefaultReadTimeoutMs: 20_000,
  readExpiryDate: jest.fn(),
}));

const deleteFile = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (preferencesStorage as unknown as { clear: () => void }).clear();
  resetHealthForTests();
  jest
    .mocked(File)
    .mockImplementation(
      (uri) => ({ delete: () => deleteFile(uri) }) as unknown as File,
    );
});

/** A read that "takes" `readMs`, as readExpiryDate records it. */
function readsIn(readMs: number, date = SampleLabelDate) {
  jest.mocked(readExpiryDate).mockImplementation(async () => {
    updateHealth({ lastLoadMs: 1_000, lastReadMs: readMs });
    return {
      kind: "found",
      date,
      raw: "BB SEP 07 28",
      imageUri: "file:///c.jpg",
    };
  });
}

describe("runModelTest", () => {
  it("reads the bundled sample with the chosen model", async () => {
    readsIn(3_000);

    const result = await runModelTest("enhanced");

    expect(Asset.loadAsync).toHaveBeenCalled();
    expect(readExpiryDate).toHaveBeenCalledWith(
      "file:///bundle/sample-label.jpg",
      { modelId: "enhanced" },
    );
    expect(result).toMatchObject({ ok: true, slow: false, readMs: 3_000 });
    // The cropped copy is not needed after a test.
    expect(deleteFile).toHaveBeenCalledWith("file:///c.jpg");
  });

  it("saves the result per model", async () => {
    readsIn(3_000);

    await runModelTest("standard");

    expect(getHealth().testRuns.standard).toMatchObject({ ok: true });
    expect(getHealth().testRuns.enhanced).toBeUndefined();
  });

  it("calls a reply over half the read timeout slow", async () => {
    readsIn(10_001);

    await expect(runModelTest("enhanced")).resolves.toMatchObject({
      ok: true,
      slow: true,
    });
  });

  it("notes a wrong date without calling it slow", async () => {
    readsIn(3_000, "2028-09-08");

    await expect(runModelTest("enhanced")).resolves.toMatchObject({
      ok: false,
      slow: false,
    });
  });

  it("counts a read that did not finish as failed and slow", async () => {
    jest
      .mocked(readExpiryDate)
      .mockResolvedValue({ kind: "error", reason: "timeout" });

    await expect(runModelTest("enhanced")).resolves.toMatchObject({
      ok: false,
      slow: true,
      readMs: null,
    });
  });
});
