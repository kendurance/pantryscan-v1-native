import { preferencesStorage } from "@/lib/preferences-storage";

import {
  DefaultHealth,
  getHealth,
  parseHealth,
  resetHealthForTests,
  serializeHealth,
  updateHealth,
} from "./health";

const storage = preferencesStorage as typeof preferencesStorage & {
  clear: () => void;
};

function stored(value: object) {
  return JSON.stringify({ version: 1, ...value });
}

beforeEach(() => {
  storage.clear();
  resetHealthForTests();
});

describe("parseHealth", () => {
  it("returns defaults when nothing is stored", () => {
    expect(parseHealth(null)).toEqual(DefaultHealth);
  });

  it.each(["{not json", "42", JSON.stringify({ version: 9, lastReadMs: 1 })])(
    "returns defaults for unreadable data %p",
    (raw) => {
      expect(parseHealth(raw)).toEqual(DefaultHealth);
    },
  );

  it("reads a full valid record", () => {
    const health = {
      inFlight: { startedAt: 1_796_316_224_519 },
      consecutiveUnfinished: 1,
      consecutiveSlow: 2,
      notice: "turned-off" as const,
      lastLoadMs: 1500,
      lastReadMs: 3400,
      testRun: { ms: 3200, ok: true },
    };
    expect(parseHealth(serializeHealth(health))).toEqual(health);
  });

  it("falls back per field, keeping the valid ones", () => {
    expect(
      parseHealth(
        stored({
          inFlight: { startedAt: -5 },
          consecutiveUnfinished: -1,
          consecutiveSlow: 1.5,
          notice: "exploded",
          lastLoadMs: "fast",
          lastReadMs: 3400,
          testRun: { ms: 3000, ok: "yes" },
        }),
      ),
    ).toEqual({ ...DefaultHealth, lastReadMs: 3400 });
  });

  it("ignores fields stored by development builds before Phase 6.5", () => {
    expect(
      parseHealth(
        stored({
          inFlight: { modelId: "enhanced", startedAt: 5 },
          notice: "stepped-down",
          testRuns: { enhanced: { ms: 9000, ok: false } },
          pendingSwitch: { from: "standard", to: "enhanced" },
        }),
      ),
    ).toEqual({ ...DefaultHealth, inFlight: { startedAt: 5 } });
  });

  it("rejects a fractional unfinished count", () => {
    expect(
      parseHealth(stored({ consecutiveUnfinished: 1.5 })).consecutiveUnfinished,
    ).toBe(0);
  });
});

describe("health store", () => {
  it("saves each update at once, so it survives the app being killed", () => {
    updateHealth({ lastReadMs: 3200 });
    updateHealth({ lastLoadMs: 1400 });

    resetHealthForTests();
    expect(getHealth()).toEqual({
      ...DefaultHealth,
      lastReadMs: 3200,
      lastLoadMs: 1400,
    });
  });

  it("is stored apart from the user's preferences", () => {
    updateHealth({ consecutiveUnfinished: 2 });
    expect(storage.getItem("preferences")).toBeNull();
    expect(storage.getItem("smart-date-health")).not.toBeNull();
  });
});
