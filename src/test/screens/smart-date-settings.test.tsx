import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import { SmartDateSettings } from "@/components/smart-date-settings";
import { useSmartDateModels } from "@/hooks/use-smart-date-models";
import { getSmartDateSupport } from "@/lib/expiry-reader/capability";
import { resetHealthForTests, updateHealth } from "@/lib/expiry-reader/health";
import type { ModelState, ModelStatus } from "@/lib/expiry-reader/model-store";
import { runModelTest } from "@/lib/expiry-reader/model-test";
import { confirm } from "@/lib/confirm";
import { getPreferences, resetPreferencesForTests } from "@/lib/preferences";
import { preferencesStorage } from "@/lib/preferences-storage";
import { toast } from "@/lib/toast";

jest.mock("@/hooks/use-smart-date-models", () => ({
  useSmartDateModels: jest.fn(),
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
  getDownloadSize: jest.fn(async () => 2_400 * MB),
  checkSpace: jest.fn(),
  download: jest.fn(),
  cancelDownload: jest.fn(async () => {}),
  deleteModel: jest.fn(async () => {}),
  deleteAll: jest.fn(async () => {}),
  beginSwitch: jest.fn(),
  commitSwitch: jest.fn(async () => true),
  rollbackSwitch: jest.fn(async () => {}),
};

function modelsAre(
  statuses: Partial<Record<"standard" | "enhanced", ModelStatus>>,
  rest: Partial<ModelState> = {},
) {
  jest.mocked(useSmartDateModels).mockReturnValue({
    statuses: {
      standard: { kind: "not-downloaded" },
      enhanced: { kind: "not-downloaded" },
      ...statuses,
    },
    totalBytesOnDisk: 0,
    pendingSwitch: null,
    ...rest,
    ...actions,
  } as ReturnType<typeof useSmartDateModels>);
}

beforeEach(() => {
  jest.clearAllMocks();
  (preferencesStorage as unknown as { clear: () => void }).clear();
  resetPreferencesForTests();
  resetHealthForTests();
  jest.mocked(getSmartDateSupport).mockReturnValue({
    supported: true,
    allowedModels: ["standard", "enhanced"],
  });
  modelsAre(
    { standard: { kind: "ready", bytes: 612 * MB } },
    {
      totalBytesOnDisk: 612 * MB,
    },
  );
});

describe("SmartDateSettings", () => {
  it("says why on a phone that cannot run it, and nothing else", async () => {
    jest.mocked(getSmartDateSupport).mockReturnValue({
      supported: false,
      reason: "memory",
      allowedModels: [],
    });
    await render(<SmartDateSettings />);

    expect(screen.getByText("Not supported on this phone")).toBeTruthy();
    expect(
      screen.getByText("This phone doesn't have enough memory for it."),
    ).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Test on this phone")).toBeNull();
  });

  it("shows each model's status and the storage used", async () => {
    await render(<SmartDateSettings />);

    expect(screen.getByText("Standard: Ready (612 MB)")).toBeTruthy();
    expect(screen.getByText("Enhanced: Not downloaded")).toBeTruthy();
    expect(screen.getByText("AI models are using 612 MB")).toBeTruthy();
  });

  it("shows download progress with a way to cancel", async () => {
    modelsAre({ enhanced: { kind: "downloading", progress: 0.42 } });
    await render(<SmartDateSettings />);

    expect(screen.getByText("Enhanced: Downloading 42%")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cancel download"));
    expect(actions.cancelDownload).toHaveBeenCalledWith("enhanced");
  });

  it("disables a model the phone lacks memory for, with the reason", async () => {
    jest.mocked(getSmartDateSupport).mockReturnValue({
      supported: true,
      allowedModels: ["standard"],
    });
    await render(<SmartDateSettings />);

    expect(
      screen.getByText("Enhanced: needs more memory than this phone has"),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Enhanced" }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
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
      await waitFor(() =>
        expect(actions.deleteModel).toHaveBeenCalledWith("standard"),
      );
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
      modelsAre({});
      await render(<SmartDateSettings />);

      await fireEvent(
        screen.getByRole("switch", { name: "Read dates from photos" }),
        "valueChange",
        false,
      );

      expect(confirm).not.toHaveBeenCalled();
    });
  });

  describe("switching to Enhanced (D3)", () => {
    beforeEach(() => {
      jest.mocked(confirm).mockResolvedValue(true);
      actions.beginSwitch.mockResolvedValue({ kind: "downloaded" });
      updateHealth({ pendingSwitch: { from: "standard", to: "enhanced" } });
    });

    it("asks first, with the exact size", async () => {
      jest.mocked(confirm).mockResolvedValue(false);
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByRole("button", { name: "Enhanced" }));

      await waitFor(() =>
        expect(confirm).toHaveBeenCalledWith(
          expect.objectContaining({
            title: "Switch to Enhanced?",
            message: expect.stringContaining("downloads 2.3 GB"),
          }),
        ),
      );
      expect(actions.beginSwitch).not.toHaveBeenCalled();
    });

    it("keeps Enhanced when the test is quick", async () => {
      jest
        .mocked(runModelTest)
        .mockResolvedValue({ ms: 6_000, readMs: 4_500, ok: true, slow: false });
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByRole("button", { name: "Enhanced" }));

      await waitFor(() => expect(actions.commitSwitch).toHaveBeenCalled());
      expect(runModelTest).toHaveBeenCalledWith("enhanced");
      expect(toast.success).toHaveBeenCalledWith("Now using Enhanced");
    });

    it("waits for the user when the test is slow", async () => {
      jest.mocked(runModelTest).mockResolvedValue({
        ms: 14_000,
        readMs: 12_000,
        ok: true,
        slow: true,
      });
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByRole("button", { name: "Enhanced" }));

      await waitFor(() => expect(runModelTest).toHaveBeenCalled());
      expect(actions.commitSwitch).not.toHaveBeenCalled();
    });

    it("reports no space without switching", async () => {
      actions.beginSwitch.mockResolvedValue({
        kind: "no-space",
        neededBytes: 2_700 * MB,
        freeBytes: 1_000 * MB,
      });
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByRole("button", { name: "Enhanced" }));

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(
          "Not enough space",
          "It needs 2.6 GB free.",
        ),
      );
      expect(runModelTest).not.toHaveBeenCalled();
    });
  });

  it("asks to keep or go back on a switch waiting for a decision", async () => {
    modelsAre(
      {
        standard: { kind: "ready", bytes: 612 * MB },
        enhanced: { kind: "ready", bytes: 2_400 * MB },
      },
      { pendingSwitch: { from: "standard", to: "enhanced" } },
    );
    await render(<SmartDateSettings />);

    expect(
      screen.getByText("Enhanced is downloaded. Keep it, or stay on Standard?"),
    ).toBeTruthy();
    await fireEvent.press(screen.getByText("Stay on Standard"));
    expect(actions.rollbackSwitch).toHaveBeenCalled();
  });

  it("tests the current model and shows the time", async () => {
    jest
      .mocked(runModelTest)
      .mockResolvedValue({ ms: 3_240, readMs: 2_000, ok: true, slow: false });
    await render(<SmartDateSettings />);

    await fireEvent.press(screen.getByText("Test on this phone"));

    expect(await screen.findByText("Read in 3.2 s.")).toBeTruthy();
    expect(runModelTest).toHaveBeenCalledWith("standard");
  });

  it("shows the last scan's timings", async () => {
    updateHealth({ lastLoadMs: 1_500, lastReadMs: 3_400 });
    await render(<SmartDateSettings />);

    expect(
      screen.getByText("Last scan: loaded in 1.5 s, read in 3.4 s."),
    ).toBeTruthy();
  });

  it("suggests a change after repeated slow reads", async () => {
    updateHealth({ consecutiveSlow: 3 });
    await render(<SmartDateSettings />);

    expect(
      screen.getByText(
        "Reading has been slow on this phone. You may prefer to turn this off.",
      ),
    ).toBeTruthy();
  });

  describe("downloading the selected model from Settings", () => {
    beforeEach(() => {
      modelsAre({});
      actions.checkSpace.mockResolvedValue({
        ok: true,
        neededBytes: 1,
        freeBytes: null,
      });
      actions.download.mockResolvedValue({ kind: "done" });
    });

    it("offers it only when the selected model is missing", async () => {
      await render(<SmartDateSettings />);
      expect(screen.getByText("Download Standard")).toBeTruthy();

      modelsAre({ standard: { kind: "ready", bytes: 612 * MB } });
      await render(<SmartDateSettings />);
      expect(screen.queryByText("Download Standard")).toBeNull();
    });

    it("asks with the size, then downloads", async () => {
      jest.mocked(confirm).mockResolvedValue(true);
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByText("Download Standard"));

      await waitFor(() =>
        expect(actions.download).toHaveBeenCalledWith("standard"),
      );
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Download Standard?" }),
      );
    });

    it("downloads nothing when declined", async () => {
      jest.mocked(confirm).mockResolvedValue(false);
      await render(<SmartDateSettings />);

      await fireEvent.press(screen.getByText("Download Standard"));

      await waitFor(() => expect(confirm).toHaveBeenCalled());
      expect(actions.download).not.toHaveBeenCalled();
    });
  });

  it("does not download again when the selected model is tapped", async () => {
    await render(<SmartDateSettings />);

    await fireEvent.press(screen.getByRole("button", { name: "Standard" }));

    expect(confirm).not.toHaveBeenCalled();
    expect(actions.beginSwitch).not.toHaveBeenCalled();
  });

  it("deletes all models after confirming", async () => {
    jest.mocked(confirm).mockResolvedValue(true);
    await render(<SmartDateSettings />);

    await fireEvent.press(screen.getByText("Delete all models"));

    await waitFor(() => expect(actions.deleteAll).toHaveBeenCalled());
  });
});
