import {
  getPreferences,
  resetPreferencesForTests,
  setPreference,
} from "@/lib/preferences";
import { preferencesStorage } from "@/lib/preferences-storage";

import { getHealth, resetHealthForTests, updateHealth } from "./health";
import { deleteModelFiles } from "./model-files";
import {
  checkUnfinishedRead,
  handleAppStateChange,
  markReadEnded,
  markReadStarted,
  resetSentinelForTests,
  shouldSuggestChange,
  takeNotice,
} from "./sentinel";

jest.mock("./model-files", () => ({
  deleteModelFiles: jest.fn(async () => {}),
}));

/** The app being killed and started again: memory is lost, storage kept. */
function relaunch() {
  resetHealthForTests();
  resetPreferencesForTests();
  resetSentinelForTests();
  return checkUnfinishedRead();
}

/** A read the OS kills: started, never ended. */
function killedRead() {
  markReadStarted(getPreferences().smartDateModel);
  return relaunch();
}

beforeEach(() => {
  jest.clearAllMocks();
  (preferencesStorage as unknown as { clear: () => void }).clear();
  resetHealthForTests();
  resetPreferencesForTests();
  resetSentinelForTests();
});

describe("crash sentinel (D6)", () => {
  it("marks a read while it runs and clears it after", () => {
    markReadStarted("standard");
    expect(getHealth().inFlight).toMatchObject({ modelId: "standard" });

    markReadEnded("completed");
    expect(getHealth().inFlight).toBeNull();
  });

  it("counts a read the app was killed in, at the next launch", () => {
    expect(killedRead()).toBe("counted");

    expect(getHealth()).toMatchObject({
      inFlight: null,
      consecutiveUnfinished: 1,
    });
    expect(getPreferences().smartDateReading).toBe(true);
  });

  it("does nothing at launch after a normal read", () => {
    markReadStarted("standard");
    markReadEnded("completed");

    expect(relaunch()).toBe("none");
    expect(getHealth().consecutiveUnfinished).toBe(0);
  });

  it("does not count a kill while the app was in the background", () => {
    markReadStarted("standard");
    handleAppStateChange("background");

    expect(relaunch()).toBe("none");
    expect(getHealth().consecutiveUnfinished).toBe(0);
  });

  it("counts again once the app is back in the foreground mid-read", () => {
    markReadStarted("standard");
    handleAppStateChange("background");
    handleAppStateChange("active");

    expect(relaunch()).toBe("counted");
  });

  it("does not mark a read that starts in the background", () => {
    handleAppStateChange("background");
    markReadStarted("standard");

    expect(getHealth().inFlight).toBeNull();
  });

  it("resets the count after a completed read", () => {
    killedRead();
    markReadStarted("standard");
    markReadEnded("completed");

    expect(getHealth().consecutiveUnfinished).toBe(0);
    // So one more kill is the first again, not the second.
    expect(killedRead()).toBe("counted");
  });

  it("keeps the count over a cancelled or failed read", () => {
    killedRead();
    markReadStarted("standard");
    markReadEnded("other");

    expect(getHealth().consecutiveUnfinished).toBe(1);
  });

  it("turns Standard off at the second kill in a row", () => {
    killedRead();
    expect(killedRead()).toBe("turned-off");

    expect(getPreferences().smartDateReading).toBe(false);
    expect(getHealth()).toMatchObject({
      inFlight: null,
      consecutiveUnfinished: 0,
      notice: "turned-off",
    });
    expect(deleteModelFiles).not.toHaveBeenCalled();
  });

  it("steps Enhanced down to Standard, deleting Enhanced", () => {
    setPreference("smartDateModel", "enhanced");
    killedRead();
    expect(killedRead()).toBe("stepped-down");

    expect(getPreferences()).toMatchObject({
      smartDateReading: true,
      smartDateModel: "standard",
    });
    expect(deleteModelFiles).toHaveBeenCalledWith("enhanced");
    // The count starts over on the new model.
    expect(getHealth().consecutiveUnfinished).toBe(0);
  });

  it("shows the message once", () => {
    killedRead();
    killedRead();

    expect(takeNotice()).toEqual({
      title: "Smart date reading turned off",
      message:
        "Smart date reading was turned off because it closed the app on this phone. You can try again in Settings.",
    });
    expect(takeNotice()).toBeNull();
    resetHealthForTests();
    expect(takeNotice()).toBeNull();
  });

  it("names the switch in the step-down message", () => {
    setPreference("smartDateModel", "enhanced");
    killedRead();
    killedRead();

    expect(takeNotice()?.title).toBe("Switched to the Standard model");
  });
});

describe("a crash while testing a new model (Phase 5)", () => {
  it("is not counted against the model in use, and is told once", () => {
    updateHealth({ pendingSwitch: { from: "standard", to: "enhanced" } });
    markReadStarted("enhanced");

    expect(relaunch()).toBe("test-crashed");

    expect(getHealth()).toMatchObject({
      inFlight: null,
      consecutiveUnfinished: 0,
      notice: "test-crashed",
    });
    expect(getPreferences().smartDateReading).toBe(true);
    expect(takeNotice()?.title).toBe("Kept the Standard model");
    expect(takeNotice()).toBeNull();
  });

  it("still counts a crash on the model in use during a switch", () => {
    updateHealth({ pendingSwitch: { from: "standard", to: "enhanced" } });

    expect(killedRead()).toBe("counted");
  });
});

describe("slow reads", () => {
  function timedOut() {
    markReadStarted("standard");
    markReadEnded("timeout");
  }

  it("suggests a change after three timeouts in a row", () => {
    timedOut();
    timedOut();
    expect(shouldSuggestChange()).toBe(false);

    timedOut();
    expect(shouldSuggestChange()).toBe(true);
    // Slowness alone changes nothing.
    expect(getPreferences()).toMatchObject({
      smartDateReading: true,
      smartDateModel: "standard",
    });
  });

  it("starts over after a read that finishes in time", () => {
    timedOut();
    timedOut();
    markReadStarted("standard");
    markReadEnded("completed");
    timedOut();

    expect(getHealth().consecutiveSlow).toBe(1);
    expect(shouldSuggestChange()).toBe(false);
  });

  it("does not count a timeout as an unfinished read", () => {
    updateHealth({ consecutiveUnfinished: 1 });
    timedOut();

    expect(getHealth().consecutiveUnfinished).toBe(1);
    expect(relaunch()).toBe("none");
  });
});
