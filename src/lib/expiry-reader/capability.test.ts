import { getSmartDateSupport, type DeviceInfo } from "./capability";

const GB = 1024 ** 3;

// The Pixel 11 used in Phase 0: Android 17 (API 37), about 11.4 GB reported.
const pixel: DeviceInfo = {
  os: "android",
  androidApiLevel: 37,
  iosVersion: null,
  totalMemory: 11_926_356 * 1024,
  cpuArchitectures: ["arm64-v8a"],
};

describe("getSmartDateSupport", () => {
  it("offers both models on the Pixel 11", () => {
    expect(getSmartDateSupport(pixel)).toEqual({
      supported: true,
      allowedModels: ["standard", "enhanced"],
    });
  });

  it("never supports web", () => {
    expect(getSmartDateSupport({ ...pixel, os: "web" })).toMatchObject({
      supported: false,
      reason: "platform",
      allowedModels: [],
    });
  });

  it("needs Android 13 (API 33) or later", () => {
    expect(
      getSmartDateSupport({ ...pixel, androidApiLevel: 32 }),
    ).toMatchObject({
      supported: false,
      reason: "os-version",
    });
    expect(
      getSmartDateSupport({ ...pixel, androidApiLevel: 33 }).supported,
    ).toBe(true);
  });

  it("needs 64-bit ARM, which the library ships for", () => {
    expect(
      getSmartDateSupport({
        ...pixel,
        cpuArchitectures: ["armeabi-v7a", "armeabi"],
      }),
    ).toMatchObject({ supported: false, reason: "cpu" });
    expect(
      getSmartDateSupport({ ...pixel, cpuArchitectures: null }),
    ).toMatchObject({
      supported: false,
      reason: "cpu",
    });
  });

  it("needs iOS 17 or later", () => {
    const iphone: DeviceInfo = {
      os: "ios",
      androidApiLevel: null,
      iosVersion: "17.4",
      totalMemory: 6 * GB,
      cpuArchitectures: null,
    };
    expect(getSmartDateSupport(iphone).supported).toBe(true);
    expect(
      getSmartDateSupport({ ...iphone, iosVersion: "16.7" }),
    ).toMatchObject({
      supported: false,
      reason: "os-version",
    });
    expect(getSmartDateSupport({ ...iphone, iosVersion: null })).toMatchObject({
      supported: false,
      reason: "os-version",
    });
  });

  describe("memory, with margins below marketed sizes", () => {
    const withMemory = (bytes: number | null) =>
      getSmartDateSupport({ ...pixel, totalMemory: bytes });

    it("offers Standard to a 4 GB phone, which reports about 3.6 GB", () => {
      expect(withMemory(3.6 * GB)).toEqual({
        supported: true,
        allowedModels: ["standard"],
      });
    });

    it("draws the Standard line at 3.5 GB", () => {
      expect(withMemory(3.5 * GB).allowedModels).toEqual(["standard"]);
      expect(withMemory(3.5 * GB - 1)).toMatchObject({
        supported: false,
        reason: "memory",
      });
    });

    it("draws the Enhanced line at 5.5 GB", () => {
      expect(withMemory(5.5 * GB - 1).allowedModels).toEqual(["standard"]);
      expect(withMemory(5.5 * GB).allowedModels).toEqual([
        "standard",
        "enhanced",
      ]);
    });

    it("treats unknown memory as too little", () => {
      expect(withMemory(null)).toMatchObject({
        supported: false,
        reason: "memory",
      });
    });
  });
});
