import { setTelemetryEnabled } from "react-native-executorch";

/**
 * One-time setup for on-device AI. Call once at module scope in the root
 * layout.
 *
 * The library reports an anonymous event to its maintainers whenever a model
 * is downloaded. PantryScan promises that nothing about a scan leaves the
 * phone, so that report is switched off before anything can download.
 *
 * This is the native file; `on-device-ai.web.ts` is an empty stand-in, so the
 * static web export never loads the native library.
 */
export function initOnDeviceAi(): void {
  setTelemetryEnabled(false);
}
