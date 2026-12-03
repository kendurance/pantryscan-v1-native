import { File } from "expo-file-system";
import {
  createLLMChatSession,
  download,
  type LLMChatSession,
  type LLMChatTurnResult,
} from "react-native-executorch";

import { preferencesStorage } from "@/lib/preferences-storage";

import { getHealth, resetHealthForTests } from "./health";
import { isModelDownloaded } from "./model-files";
import { prepareImage } from "./prepare-image";
import { isReadingExpiryDate, readExpiryDate } from "./read-expiry-date";

jest.mock("./model-files", () => ({
  isModelDownloaded: jest.fn(),
  modelConfig: jest.fn(() => ({ modelPath: "model.pte" })),
}));
jest.mock("./prepare-image", () => ({ prepareImage: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));

const deleteFile = jest.fn();
const today = new Date(2026, 11, 3);
const options = { modelId: "standard", today, dateOrder: "mdy" } as const;

function turnWith(reply: string): LLMChatTurnResult {
  return {
    messages: [{ role: "assistant", content: reply }],
    stats: [],
    finishReason: "stop",
  };
}

type FakeSession = LLMChatSession & {
  sendMessage: jest.Mock;
  stop: jest.Mock;
  dispose: jest.Mock;
};

function fakeSession(
  sendMessage: () => Promise<LLMChatTurnResult>,
): FakeSession {
  return {
    sendMessage: jest.fn(sendMessage),
    stop: jest.fn(),
    dispose: jest.fn(),
    getHistory: jest.fn(() => []),
    getKVCacheState: jest.fn(),
  } as unknown as FakeSession;
}

/** A session whose generation runs until `stop()`, like the real one. */
function slowSession(): FakeSession {
  let end: () => void = () => {};
  const turn = new Promise<LLMChatTurnResult>((resolve) => {
    end = () => resolve({ messages: [], stats: [], finishReason: "cancelled" });
  });
  const session = fakeSession(() => turn);
  session.stop.mockImplementation(() => end());
  return session;
}

function useSession(session: FakeSession) {
  jest.mocked(createLLMChatSession).mockResolvedValue(session);
}

beforeEach(() => {
  jest.clearAllMocks();
  (preferencesStorage as unknown as { clear: () => void }).clear();
  resetHealthForTests();
  jest.mocked(isModelDownloaded).mockResolvedValue(true);
  jest.mocked(prepareImage).mockResolvedValue({
    image: {
      data: new Uint8Array(3),
      width: 1,
      height: 1,
      format: "rgb",
      layout: "hwc",
    },
    previewUri: "file:///cache/cropped.jpg",
    durationMs: 1,
  } as Awaited<ReturnType<typeof prepareImage>>);
  jest.mocked(download).mockImplementation(async (config) => config);
  jest
    .mocked(File)
    .mockImplementation(
      (uri) => ({ uri, delete: () => deleteFile(uri) }) as unknown as File,
    );
});

afterEach(() => {
  expect(isReadingExpiryDate()).toBe(false);
});

describe("readExpiryDate", () => {
  it("finds the date and hands the cropped photo to the caller", async () => {
    const session = fakeSession(async () =>
      turnWith("BEST BY 28MAY2027 GT 13:16"),
    );
    useSession(session);

    const result = await readExpiryDate("file:///photo.jpg", options);

    expect(result).toEqual({
      kind: "found",
      date: "2027-05-28",
      raw: "BEST BY 28MAY2027 GT 13:16",
      imageUri: "file:///cache/cropped.jpg",
    });
    // The confirm screen shows the cropped photo, so it is kept.
    expect(deleteFile).not.toHaveBeenCalled();
    expect(session.dispose).toHaveBeenCalledTimes(1);
  });

  it("returns none, with the photo, when no date can be read", async () => {
    useSession(fakeSession(async () => turnWith("NONE")));

    await expect(readExpiryDate("file:///photo.jpg", options)).resolves.toEqual(
      {
        kind: "none",
        raw: "NONE",
        imageUri: "file:///cache/cropped.jpg",
      },
    );
  });

  it("passes the camera frame to image preparation", async () => {
    useSession(fakeSession(async () => turnWith("NONE")));
    const crop = { x: 0.1, y: 0.4, width: 0.8, height: 0.2 };

    await readExpiryDate("file:///photo.jpg", { ...options, crop });

    expect(prepareImage).toHaveBeenCalledWith("file:///photo.jpg", { crop });
  });

  it("never downloads: a missing model is reported", async () => {
    jest.mocked(isModelDownloaded).mockResolvedValue(false);

    await expect(readExpiryDate("file:///photo.jpg", options)).resolves.toEqual(
      {
        kind: "error",
        reason: "model-missing",
      },
    );
    expect(download).not.toHaveBeenCalled();
    expect(prepareImage).not.toHaveBeenCalled();
  });

  it("turns a model error into a failed result and cleans up", async () => {
    const session = fakeSession(async () => {
      throw new Error("Out of memory");
    });
    useSession(session);

    await expect(readExpiryDate("file:///photo.jpg", options)).resolves.toEqual(
      {
        kind: "error",
        reason: "failed",
        message: "Out of memory",
      },
    );
    expect(session.dispose).toHaveBeenCalled();
    expect(deleteFile).toHaveBeenCalledWith("file:///cache/cropped.jpg");
  });

  it("turns a load error into a failed result", async () => {
    jest
      .mocked(createLLMChatSession)
      .mockRejectedValue(new Error("Bad model file"));

    await expect(
      readExpiryDate("file:///photo.jpg", options),
    ).resolves.toMatchObject({
      kind: "error",
      reason: "failed",
      message: "Bad model file",
    });
    expect(deleteFile).toHaveBeenCalledWith("file:///cache/cropped.jpg");
  });

  it("stops a read that runs past the read timeout", async () => {
    const session = slowSession();
    useSession(session);

    const result = await readExpiryDate("file:///photo.jpg", {
      ...options,
      readTimeoutMs: 10,
    });

    expect(result).toEqual({ kind: "error", reason: "timeout" });
    expect(session.stop).toHaveBeenCalled();
    expect(session.dispose).toHaveBeenCalled();
    expect(deleteFile).toHaveBeenCalledWith("file:///cache/cropped.jpg");
    // A slow read, not a crash (Phase 4).
    expect(getHealth()).toMatchObject({ inFlight: null, consecutiveSlow: 1 });
  });

  it("marks the read for the crash sentinel while the model runs", async () => {
    let markedDuringRead: unknown;
    useSession(
      fakeSession(async () => {
        markedDuringRead = getHealth().inFlight;
        return turnWith("NONE");
      }),
    );

    await readExpiryDate("file:///photo.jpg", options);

    expect(markedDuringRead).toMatchObject({ modelId: "standard" });
    expect(getHealth().inFlight).toBeNull();
  });

  it("does not mark a read that never reaches the model", async () => {
    jest.mocked(isModelDownloaded).mockResolvedValue(false);

    await readExpiryDate("file:///photo.jpg", options);

    expect(getHealth().inFlight).toBeNull();
    expect(createLLMChatSession).not.toHaveBeenCalled();
  });

  it("gives up on a slow load, and frees the model when it arrives", async () => {
    const session = fakeSession(async () => turnWith("NONE"));
    let finishLoading: (s: LLMChatSession) => void = () => {};
    jest.mocked(createLLMChatSession).mockReturnValue(
      new Promise((resolve) => {
        finishLoading = resolve;
      }),
    );

    const result = await readExpiryDate("file:///photo.jpg", {
      ...options,
      loadTimeoutMs: 10,
    });

    expect(result).toEqual({ kind: "error", reason: "timeout" });
    // Still busy: the abandoned load holds memory until it finishes, so a
    // kill now still counts.
    expect(isReadingExpiryDate()).toBe(true);
    expect(getHealth().inFlight).not.toBeNull();
    await expect(readExpiryDate("file:///photo.jpg", options)).resolves.toEqual(
      {
        kind: "error",
        reason: "busy",
      },
    );

    finishLoading(session);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(session.dispose).toHaveBeenCalled();
    expect(session.sendMessage).not.toHaveBeenCalled();
    expect(getHealth().inFlight).toBeNull();
  });

  it("stops when the caller aborts mid-read", async () => {
    const session = slowSession();
    useSession(session);
    const controller = new AbortController();

    const reading = readExpiryDate("file:///photo.jpg", {
      ...options,
      signal: controller.signal,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    controller.abort();

    await expect(reading).resolves.toEqual({
      kind: "error",
      reason: "cancelled",
    });
    expect(session.stop).toHaveBeenCalled();
    expect(session.dispose).toHaveBeenCalled();
  });

  it("returns cancelled at once for an already aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      readExpiryDate("file:///photo.jpg", {
        ...options,
        signal: controller.signal,
      }),
    ).resolves.toEqual({ kind: "error", reason: "cancelled" });
    expect(prepareImage).not.toHaveBeenCalled();
  });

  it("allows one read at a time", async () => {
    const session = slowSession();
    useSession(session);
    const controller = new AbortController();

    const first = readExpiryDate("file:///a.jpg", {
      ...options,
      signal: controller.signal,
    });
    await expect(readExpiryDate("file:///b.jpg", options)).resolves.toEqual({
      kind: "error",
      reason: "busy",
    });

    controller.abort();
    await first;
  });

  it("records how long loading and reading took", async () => {
    let now = 1_000;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    jest.mocked(createLLMChatSession).mockImplementation(async () => {
      now += 1_500;
      return fakeSession(async () => {
        now += 3_200;
        return turnWith("NONE");
      });
    });

    await readExpiryDate("file:///photo.jpg", options);

    expect(getHealth()).toMatchObject({ lastLoadMs: 1_500, lastReadMs: 3_200 });
    jest.mocked(Date.now).mockRestore();
  });

  it("asks for the reply with no example dates and a token cap", async () => {
    const session = fakeSession(async () => turnWith("NONE"));
    useSession(session);

    await readExpiryDate("file:///photo.jpg", options);

    const [content] = session.sendMessage.mock.calls[0] as [unknown[]];
    expect(content[0]).toMatchObject({ kind: "image" });
    expect(content[1]).toMatch(/^Copy all the text printed near the expiry/);
    expect(createLLMChatSession).toHaveBeenCalledWith(expect.anything(), {
      generationConfig: { maxNewTokens: 96, temperature: 0 },
    });
  });
});
