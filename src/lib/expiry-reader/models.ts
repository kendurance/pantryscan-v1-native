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
  /**
   * Where the model comes from, for the Labs screen and the README. Checked
   * against Hugging Face on 2026-12-03; the files are pinned by the library's
   * version tag, so they change only with a library update.
   */
  about: {
    model: "LFM2.5-VL-450M",
    maker: "Liquid AI",
    /** The original weights and model card. */
    modelUrl: "https://huggingface.co/LiquidAI/LFM2.5-VL-450M",
    /** What the model is built from. */
    parts:
      "LFM2.5-350M language model with an 86M SigLIP2 vision encoder; reads images at up to 512 x 512",
    /** Who converted it for phones, and where the converted files live. */
    exportedBy: "Software Mansion, for React Native ExecuTorch 0.11",
    exportUrl: "https://huggingface.co/software-mansion/LFM2.5-ExecuTorch",
    /** The build the app downloads (`XNNPACK_8DA4W`). */
    build:
      "ExecuTorch .pte for the XNNPACK CPU backend, quantized 8da4w: 4-bit weights, 8-bit activations quantized on the fly",
    license: "LFM Open License v1.0",
    licenseNote:
      "Free to use, including commercially, for organizations under US$10 million in annual revenue",
  },
} as const;
