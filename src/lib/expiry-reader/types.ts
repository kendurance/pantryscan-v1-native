/** The two model tiers offered for smart date reading (D1). */
export type SmartDateModelId = "standard" | "enhanced";

/**
 * Whether numeric dates like 05/12/27 are read month first (US) or day first
 * (most other regions). Comes from the device locale (D10).
 */
export type DateOrder = "mdy" | "dmy";

/** Why a read produced no date. */
export type ReadErrorReason =
  /** The model took longer than the load or read limit (D5). */
  | "timeout"
  /** The feature cannot run here (web, or an unsupported phone). */
  | "unavailable"
  /** The model is not downloaded; nothing is downloaded without consent (D2). */
  | "model-missing"
  /** Another read is still running or still winding down. */
  | "busy"
  /** The caller aborted the read (Retake, or the screen closed). */
  | "cancelled"
  /** Anything else: the model or the image preparation threw. */
  | "failed";

/**
 * What `readExpiryDate` returns. Every date is local `YYYY-MM-DD`, the format
 * the pantry database stores.
 *
 * `found`, `ambiguous`, and `none` carry `imageUri`: the cropped photo the
 * model read, for the confirm screen. The caller owns that file and deletes it
 * when the screen closes. `raw` is the model's reply, kept for debugging and
 * evaluation.
 */
export type ReadResult =
  | { kind: "found"; date: string; raw: string; imageUri: string }
  | {
      kind: "ambiguous";
      /** Both readings of a numeric date, the locale's reading first. */
      options: [string, string];
      raw: string;
      imageUri: string;
    }
  | { kind: "none"; raw: string; imageUri: string }
  | { kind: "error"; reason: ReadErrorReason; message?: string };

/**
 * What the parser can make of a reply on its own, before the read attaches
 * the image.
 */
export type ParsedDate =
  | { kind: "found"; date: string }
  | { kind: "ambiguous"; options: [string, string] }
  | { kind: "none" };
