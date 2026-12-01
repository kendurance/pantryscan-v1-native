import { Appearance } from "react-native";

import {
  DefaultPreferences,
  getPreferences,
  parsePreferences,
  resetPreferencesForTests,
  serializePreferences,
  setPreference,
  subscribeToPreferences,
} from "./preferences";
import { preferencesStorage } from "./preferences-storage";

const storage = preferencesStorage as typeof preferencesStorage & {
  clear: () => void;
};

function stored(value: object) {
  return JSON.stringify({ version: 1, ...value });
}

beforeEach(() => {
  storage.clear();
  resetPreferencesForTests();
  jest.spyOn(Appearance, "setColorScheme").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("parsePreferences", () => {
  it("reads a valid stored value", () => {
    expect(
      parsePreferences(
        stored({
          theme: "dark",
          reminderLeadDays: 7,
          reminderTime: { hour: 18, minute: 30 },
        }),
      ),
    ).toEqual({
      theme: "dark",
      reminderLeadDays: 7,
      reminderTime: { hour: 18, minute: 30 },
    });
  });

  it("returns defaults when nothing is stored", () => {
    expect(parsePreferences(null)).toEqual(DefaultPreferences);
  });

  it("returns defaults for malformed JSON", () => {
    expect(parsePreferences("{not json")).toEqual(DefaultPreferences);
  });

  it("returns defaults for a value that is not an object", () => {
    expect(parsePreferences("42")).toEqual(DefaultPreferences);
  });

  it("returns defaults for an unknown version", () => {
    expect(
      parsePreferences(JSON.stringify({ version: 99, theme: "dark" })),
    ).toEqual(DefaultPreferences);
  });

  it("returns defaults when the version is missing", () => {
    expect(parsePreferences(JSON.stringify({ theme: "dark" }))).toEqual(
      DefaultPreferences,
    );
  });

  it("falls back per field, keeping the valid ones", () => {
    expect(
      parsePreferences(
        stored({
          theme: "purple",
          reminderLeadDays: 4,
          reminderTime: { hour: 7, minute: 15 },
        }),
      ),
    ).toEqual({
      theme: DefaultPreferences.theme,
      reminderLeadDays: DefaultPreferences.reminderLeadDays,
      reminderTime: { hour: 7, minute: 15 },
    });
  });

  it.each([
    { hour: 24, minute: 0 },
    { hour: 9, minute: 60 },
    { hour: 9.5, minute: 0 },
    { hour: "9", minute: 0 },
    null,
  ])("rejects an invalid reminder time %p", (reminderTime) => {
    expect(parsePreferences(stored({ reminderTime })).reminderTime).toEqual(
      DefaultPreferences.reminderTime,
    );
  });

  it("round-trips through serializePreferences", () => {
    const preferences = {
      theme: "light" as const,
      reminderLeadDays: 0,
      reminderTime: { hour: 6, minute: 45 },
    };
    expect(parsePreferences(serializePreferences(preferences))).toEqual(
      preferences,
    );
  });
});

describe("preferences store", () => {
  it("loads saved preferences on first read and applies the theme", () => {
    storage.setItem("preferences", stored({ theme: "dark" }));

    expect(getPreferences().theme).toBe("dark");
    expect(Appearance.setColorScheme).toHaveBeenCalledWith("dark");
  });

  it("resets native UI to the system scheme for the system preference", () => {
    getPreferences();

    expect(Appearance.setColorScheme).toHaveBeenCalledWith("unspecified");
  });

  it("persists a change and notifies subscribers", () => {
    const listener = jest.fn();
    subscribeToPreferences(listener);

    setPreference("reminderLeadDays", 5);

    expect(getPreferences().reminderLeadDays).toBe(5);
    expect(parsePreferences(storage.getItem("preferences")).reminderLeadDays).toBe(5);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("applies a theme change to native UI", () => {
    getPreferences();
    (Appearance.setColorScheme as jest.Mock).mockClear();

    setPreference("theme", "light");

    expect(Appearance.setColorScheme).toHaveBeenCalledWith("light");
  });

  it("leaves native UI alone for non-theme changes", () => {
    getPreferences();
    (Appearance.setColorScheme as jest.Mock).mockClear();

    setPreference("reminderTime", { hour: 8, minute: 0 });

    expect(Appearance.setColorScheme).not.toHaveBeenCalled();
  });

  it("stops notifying after unsubscribe", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeToPreferences(listener);
    unsubscribe();

    setPreference("theme", "dark");

    expect(listener).not.toHaveBeenCalled();
  });
});
