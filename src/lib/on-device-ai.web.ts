/**
 * Web stand-in for `on-device-ai.ts`. On-device AI is not offered on web, and
 * importing the native library there would break the static export.
 */
export function initOnDeviceAi(): void {}
