import { act, renderHook } from "@testing-library/react-native";
import { Appearance } from "react-native";
import * as ReactNative from "react-native";

import { useColorScheme } from "./use-color-scheme";

import { resetPreferencesForTests, setPreference } from "@/lib/preferences";

beforeEach(() => {
  resetPreferencesForTests();
  jest.spyOn(Appearance, "setColorScheme").mockImplementation(() => {});
  jest.spyOn(ReactNative, "useColorScheme").mockReturnValue("light");
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("useColorScheme", () => {
  it("follows the system scheme by default", async () => {
    const { result } = await renderHook(() => useColorScheme());

    expect(result.current).toBe("light");
  });

  it("switches immediately when the preference overrides the system", async () => {
    const { result } = await renderHook(() => useColorScheme());

    await act(() => setPreference("theme", "dark"));
    expect(result.current).toBe("dark");

    await act(() => setPreference("theme", "system"));
    expect(result.current).toBe("light");
  });
});
