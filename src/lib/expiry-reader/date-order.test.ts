import { deviceDateOrder } from "./date-order";

describe("deviceDateOrder", () => {
  it("reads month first for the US", () => {
    expect(deviceDateOrder("en-US")).toBe("mdy");
  });

  it("reads day first for the UK, Germany, and Mexico", () => {
    expect(deviceDateOrder("en-GB")).toBe("dmy");
    expect(deviceDateOrder("de-DE")).toBe("dmy");
    expect(deviceDateOrder("es-MX")).toBe("dmy");
  });

  it("treats year-first locales as month before day", () => {
    // Japan prints 2026/12/31; month still comes before day.
    expect(deviceDateOrder("ja-JP")).toBe("mdy");
  });

  it("falls back to month first for an invalid locale", () => {
    expect(deviceDateOrder("not a locale")).toBe("mdy");
  });
});
