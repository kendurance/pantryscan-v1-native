import { AppState } from "react-native";
import { setTelemetryEnabled } from "react-native-executorch";

import {
  checkUnfinishedRead,
  handleAppStateChange,
} from "@/lib/expiry-reader/sentinel";

/**
 * One-time setup for on-device AI. Call once at module scope in the root
 * layout.
 *
 * The library reports an anonymous event to its maintainers whenever a model
 * is downloaded. PantryScan promises that nothing about a scan leaves the
 * phone, so that report is switched off before anything can download.
 *
 * Then the crash sentinel (D6) checks whether the app was killed mid-read,
 * and starts following the app's foreground and background state.
 *
 * This is the native file; `on-device-ai.web.ts` is an empty stand-in, so the
 * static web export never loads the native library.
 */
export function initOnDeviceAi(): void {
  setTelemetryEnabled(false);
  checkUnfinishedRead();
  AppState.addEventListener("change", handleAppStateChange);
}
