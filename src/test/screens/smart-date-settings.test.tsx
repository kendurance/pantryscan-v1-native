import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import { SmartDateSettings } from "@/components/smart-date-settings";
import { useSmartDateModel } from "@/hooks/use-smart-date-model";
import { getSmartDateSupport } from "@/lib/expiry-reader/capability";
import { resetHealthForTests, updateHealth } from "@/lib/expiry-reader/health";
import type { ModelState, ModelStatus } from "@/lib/expiry-reader/model-store";
import { runModelTest } from "@/lib/expiry-reader/model-test";
import { confirm } from "@/lib/confirm";
import { getPreferences, resetPreferencesForTests } from "@/lib/preferences";
import { preferencesStorage } from "@/lib/preferences-storage";
import { toast } from "@/lib/toast";

jest.mock("@/hooks/use-smart-date-model", () => ({
  useSmartDateModel: jest.fn(),
}));
jest.mock("@/lib/expiry-reader/capability", () => ({
  getSmartDateSupport: jest.fn(),
}));
jest.mock("@/lib/expiry-reader/model-test", () => ({
  runModelTest: jest.fn(),
}));
jest.mock("@/lib/confirm", () => ({ confirm: jest.fn() }));
jest.mock("@/lib/toast", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));
jest.mock("@react-native-community/netinfo", () => ({
  useNetInfo: () => ({ type: "wifi" }),
}));

const MB = 1024 ** 2;

/** The actions the section calls, as mocks. */
const actions = {
  getDownloadSize: jest.fn(async () => 612 * MB),
  checkSpace: jest.fn(),
  download: jest.fn(),
  cancelDownload: jest.fn(async () => {}),
  deleteModel: jest.fn(async () => {}),
  deleteAll: jest.fn(async () => {}),
};

function modelIs(status: ModelStatus, rest: Partial<ModelState> = {}) {
  jest.mocked(useSmartDateModel).mockReturnValue({
    status,
    totalBytesOnDisk: 0,
    ...rest,
    ...actions,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  (preferencesStorage as unknown as { clear: () => void }).clear();
  resetPreferencesForTests();
  resetHealthForTests();
  jest.mocked(getSmartDateSupport).mockReturnValue({ supported: true });
  modelIs({ kind: "ready", bytes: 612 * MB }, { totalBytesOnDisk: 612 * MB });
});

describe("SmartDateSettings", () => {
  it("says why on a phone that cannot run it, and nothing else", async () => {
    jest.mocked(getSmartDateSupport).mockReturnValue({
      supported: false,
      reason: "memory",
    });
    await render(<SmartDateSettings />);

    expect(screen.getByText("Not supported on this phone")).toBeTruthy();
    expect(
      screen.getByText("This phone doesn't have enough memory for it."),
    ).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Test on this phone")).toBeNull();
  });

  it("shows the model's status and the storage used", async () => {
    await render(<SmartDateSettings />);

    expect(screen.getByText("Model: Ready (612 MB)")).toBeTruthy();
    expect(screen.getByText("AI models are using 612 MB")).toBeTruthy();
    expect(screen.queryByText("Download model")).toBeNull();
  });

  it("shows download progress with a way to cancel", async () => {
    modelIs({ kind: "downloading", progress: 0.42 });
    await render(<SmartDateSettings />);

    expect(screen.getByText("Model: Downloading 42%")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cancel download"));
    expect(actions.cancelDownload).toHaveBeenCalled();
  });

  describe("turning it off", () => {
    it("offers to delete the downloaded model", async () => {
      jest.mocked(confirm).mockResolvedValue(true);
      await render(<SmartDateSettings />);

      await fireEvent(
        screen.getByRole("switch", { name: "Read dates from photos" }),
        "valueChange",
        false,
      );

      expect(getPreferences().smartDateReading).toBe(false);
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Also delete the downloaded model (612 MB)?",
          cancelLabel: "Keep",
        }),
      );
      await waitFor(() => expect(actions.deleteModel).toHaveBeenCalled());
    });

    it("keeps the model when the user says Keep", async () => {
      jest.mocked(confirm).mockResolvedValue(false);
      await render(<SmartDateSettings />);

      await fireEvent(
        screen.getByRole("switch", { name: "Read dates from photos" }),
        "valueChange",
        false,
      );

      expect(getPreferences().smartDateReading).toBe(false);
      expect(actions.deleteModel).not.toHaveBeenCalled();
    });

    it("does not ask when nothing is downloaded", async () => {
      modelIs({ kind: "not-downloaded" });
      await render(<SmartDateSettings />);

      await fireEvent(
        screen.getByRole("switch", { name: "Read dates from photos" }),
        "valueChange",
        false,
      );

      expect(confirm).not.toHaveBeenCalled();
    });
  });

  it("tests the model and shows the time", async () => {
    jest
      .mocked(runModelTest)
      .mockResolvedValue({ ms: 3_240, readMs: 2_000, ok: true, slow: false });
    await render(<SmartDateSettings />);

    await fireEvent.press(screen.getByText("Test on this phone"));

    expect(await screen.findByText("Read in 3.2 s.")).toBeTruthy();
    expect(runModelTest).toHaveBeenCalled();
  });

  it("shows the last saved test", async () => {
    updateHealth({ testRun: { ms: 4_100, ok: true } });
    await render(<SmartDateSettings />);

    expect(screen.getByText("Last test: Read in 4.1 s.")).toBeTruthy();
  });

  it("shows the last scan's timings", async () => {
    updateHealth({ lastLoadMs: 1_500, lastReadMs: 3_400 });
    await render(<SmartDateSettings />);

    expect(
      screen.getByText("Last scan: loaded in 1.5 s, read in 3.4 s."),
    ).toBeTruthy();
  });

  it("suggests turning it off after repeated slow reads", async () => {
    updateHealth({ consecutiveSlow: 3 });
    await render(<SmartDateSettings />);

    expect(
      screen.getByText(
        "Reading has been slow on this phone. You may prefer to turn this off.",
      ),
    ).toBeTruthy();
  });

  describe("downloading the model from Settings", () => {
    beforeEach(() => {
      modelIs({ kind: "not-downloaded" });
      actions.checkSpace.mockResolvedValue({
        ok: true,
        neededBytes: 1,
        freeBytes: null,
      });
      actions.download.mockResolvedValue({ kind: "done" });
    });

    it("offers it when the model is missing", async () => {
      await render(<SmartDateSettings />);
      expect(screen.getByText("Model: Not downloaded")).toBeTruthy();
      expect(screen.getByText("Download model")).toBeTruthy();
    });

    it("asks with the size, then downloads", async () => {
      jest.mocked(confirm).mockResolvedValue(true);
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByText("Download model"));

      await waitFor(() => expect(actions.download).toHaveBeenCalled());
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Download the model?",
          message: expect.stringContaining("downloads 612 MB"),
        }),
      );
    });

    it("downloads nothing when declined", async () => {
      jest.mocked(confirm).mockResolvedValue(false);
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByText("Download model"));

      await waitFor(() => expect(confirm).toHaveBeenCalled());
      expect(actions.download).not.toHaveBeenCalled();
    });

    it("reports no space without downloading", async () => {
      jest.mocked(confirm).mockResolvedValue(true);
      actions.checkSpace.mockResolvedValue({
        ok: false,
        neededBytes: 900 * MB,
        freeBytes: 100 * MB,
      });
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByText("Download model"));

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "Not enough space",
          "It needs 900 MB free.",
        ),
      );
      expect(actions.download).not.toHaveBeenCalled();
    });
  });

  it("deletes all models after confirming", async () => {
    jest.mocked(confirm).mockResolvedValue(true);
    await render(<SmartDateSettings />);

    await fireEvent.press(screen.getByText("Delete all models"));

    await waitFor(() => expect(actions.deleteAll).toHaveBeenCalled());
  });
});
