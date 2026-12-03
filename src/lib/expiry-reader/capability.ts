import * as Device from "expo-device";
import { Platform } from "react-native";

import { SmartDateModels } from "./models";
import type { SmartDateModelId } from "./types";

export type DeviceInfo = {
  os: typeof Platform.OS;
  /** Android API level, or null elsewhere. */
  androidApiLevel: number | null;
  /** iOS version, such as "17.4", or null elsewhere. */
  iosVersion: string | null;
  /** Total RAM in bytes, as the OS reports it. */
  totalMemory: number | null;
  /** ABIs, such as "arm64-v8a". */
  cpuArchitectures: string[] | null;
};

export type UnsupportedReason = "platform" | "os-version" | "cpu" | "memory";

export type SmartDateSupport = {
  supported: boolean;
  reason?: UnsupportedReason;
  /** The models this phone has enough memory for, smallest first. */
  allowedModels: SmartDateModelId[];
};

/** Android 13 (API 33) and iOS 17, per the plan's capability rules. */
const MinAndroidApiLevel = 33;
const MinIosMajor = 17;

/**
 * Whether smart date reading can be offered on this phone, and with which
 * models. A pure function of `device` so it can be tested without a phone;
 * at runtime the caller passes nothing and gets the current device.
 *
 * Passing this check does not guarantee a read succeeds: free memory at the
 * moment of use can still run out. Phase 4's crash sentinel covers that.
 */
export function getSmartDateSupport(
  device: DeviceInfo = currentDevice(),
): SmartDateSupport {
  const unsupported = (reason: UnsupportedReason): SmartDateSupport => ({
    supported: false,
    reason,
    allowedModels: [],
  });

  if (device.os !== "android" && device.os !== "ios") {
    return unsupported("platform");
  }
  if (device.os === "android") {
    if ((device.androidApiLevel ?? 0) < MinAndroidApiLevel) {
      return unsupported("os-version");
    }
    // The library ships no 32-bit code (Phase 0), so a 32-bit phone could
    // install a universal APK and still have no AI library.
    if (!device.cpuArchitectures?.includes("arm64-v8a")) {
      return unsupported("cpu");
    }
  }
  if (device.os === "ios") {
    const major = Number.parseInt(device.iosVersion ?? "", 10);
    if (!(major >= MinIosMajor)) return unsupported("os-version");
  }

  const memory = device.totalMemory ?? 0;
  const allowedModels = Object.values(SmartDateModels)
    .filter((model) => memory >= model.minMemoryBytes)
    .sort((a, b) => a.minMemoryBytes - b.minMemoryBytes)
    .map((model) => model.id);
  if (allowedModels.length === 0) return unsupported("memory");

  return { supported: true, allowedModels };
}

function currentDevice(): DeviceInfo {
  return {
    os: Platform.OS,
    androidApiLevel: Platform.OS === "android" ? Device.platformApiLevel : null,
    iosVersion: Platform.OS === "ios" ? Device.osVersion : null,
    totalMemory: Device.totalMemory,
    cpuArchitectures: Device.supportedCpuArchitectures,
  };
}
