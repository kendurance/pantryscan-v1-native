import type { SmartDateModelId } from "./types";

const MB = 1024 ** 2;
const GB = 1024 ** 3;

export type SmartDateModel = {
  id: SmartDateModelId;
  /** Shown in Settings. */
  name: string;
  /** Rough size for labels; the consent sheet asks the server for the exact one. */
  sizeLabel: string;
  /**
   * The same rough size in bytes, for the free space check when the server
   * does not report the real one.
   */
  approxBytes: number;
  /**
   * The least `Device.totalMemory` that offers this model. Phones report less
   * than their marketed RAM (a "4 GB" phone reports about 3.5 to 3.7 GB), so
   * these sit below the marketed sizes. Adjust after Phase 6.
   */
  minMemoryBytes: number;
};

/**
 * The model registry, free of the AI library so that capability checks and
 * Settings can use it on every platform. The library's config for each id
 * lives in `model-files.ts` (native only).
 */
export const SmartDateModels: Record<SmartDateModelId, SmartDateModel> = {
  standard: {
    id: "standard",
    name: "Standard",
    sizeLabel: "about 650 MB",
    approxBytes: 650 * MB,
    minMemoryBytes: 3.5 * GB,
  },
  enhanced: {
    id: "enhanced",
    name: "Enhanced",
    sizeLabel: "about 2.5 GB",
    approxBytes: 2.5 * GB,
    minMemoryBytes: 5.5 * GB,
  },
};
