const MB = 1024 ** 2;
const GB = 1024 ** 3;

/**
 * The one model smart date reading uses (D1, D12), free of the AI library so
 * that capability checks and Settings can use it on every platform. The
 * library's config lives in `model-files.ts` (native only).
 */
export const SmartDateModel = {
  /** Shown in Settings. */
  name: "Standard",
  /** Rough size for labels; the consent sheet asks the server for the exact one. */
  sizeLabel: "about 650 MB",
  /**
   * The same rough size in bytes, for the free space check when the server
   * does not report the real one.
   */
  approxBytes: 650 * MB,
  /**
   * The least `Device.totalMemory` that offers the feature. Phones report less
   * than their marketed RAM (a "4 GB" phone reports about 3.5 to 3.7 GB), so
   * this sits below the marketed size.
   */
  minMemoryBytes: 3.5 * GB,
} as const;
