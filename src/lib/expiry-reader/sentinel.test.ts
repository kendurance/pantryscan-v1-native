import { getPreferences, resetPreferencesForTests } from "@/lib/preferences";
import { preferencesStorage } from "@/lib/preferences-storage";

import { getHealth, resetHealthForTests, updateHealth } from "./health";
import {
  checkUnfinishedRead,
  handleAppStateChange,
  markReadEnded,
  markReadStarted,
  resetSentinelForTests,
  shouldSuggestChange,
  takeNotice,
} from "./sentinel";

/** The app being killed and started again: memory is lost, storage kept. */
function relaunch() {
  resetHealthForTests();
  resetPreferencesForTests();
  resetSentinelForTests();
  return checkUnfinishedRead();
}

/** A read the OS kills: started, never ended. */
function killedRead() {
  markReadStarted();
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
    markReadStarted();
    expect(getHealth().inFlight).toEqual({ startedAt: expect.any(Number) });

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
    markReadStarted();
    markReadEnded("completed");

    expect(relaunch()).toBe("none");
    expect(getHealth().consecutiveUnfinished).toBe(0);
  });

  it("does not count a kill while the app was in the background", () => {
    markReadStarted();
    handleAppStateChange("background");

    expect(relaunch()).toBe("none");
    expect(getHealth().consecutiveUnfinished).toBe(0);
  });

  it("counts again once the app is back in the foreground mid-read", () => {
    markReadStarted();
    handleAppStateChange("background");
    handleAppStateChange("active");

    expect(relaunch()).toBe("counted");
  });

  it("does not mark a read that starts in the background", () => {
    handleAppStateChange("background");
    markReadStarted();

    expect(getHealth().inFlight).toBeNull();
  });

  it("resets the count after a completed read", () => {
    killedRead();
    markReadStarted();
    markReadEnded("completed");

    expect(getHealth().consecutiveUnfinished).toBe(0);
    // So one more kill is the first again, not the second.
    expect(killedRead()).toBe("counted");
  });

  it("keeps the count over a cancelled or failed read", () => {
    killedRead();
    markReadStarted();
    markReadEnded("other");

    expect(getHealth().consecutiveUnfinished).toBe(1);
  });

  it("turns the feature off at the second kill in a row", () => {
    killedRead();
    expect(killedRead()).toBe("turned-off");

    expect(getPreferences().smartDateReading).toBe(false);
    expect(getHealth()).toMatchObject({
      inFlight: null,
      consecutiveUnfinished: 0,
      notice: "turned-off",
    });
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
});

describe("slow reads", () => {
  function timedOut() {
    markReadStarted();
    markReadEnded("timeout");
  }

  it("suggests a change after three timeouts in a row", () => {
    timedOut();
    timedOut();
    expect(shouldSuggestChange()).toBe(false);

    timedOut();
    expect(shouldSuggestChange()).toBe(true);
    // Slowness alone changes nothing.
    expect(getPreferences().smartDateReading).toBe(true);
  });

  it("starts over after a read that finishes in time", () => {
    timedOut();
    timedOut();
    markReadStarted();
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
