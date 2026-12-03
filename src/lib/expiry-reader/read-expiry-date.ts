import { File } from "expo-file-system";
import {
  createLLMChatSession,
  download,
  type LLMChatSession,
  type LLMChatTurnResult,
} from "react-native-executorch";

import { deviceDateOrder } from "./date-order";
import { updateHealth } from "./health";
import { isModelDownloaded, modelConfig } from "./model-files";
import { parseResponse } from "./parse-response";
import { prepareImage, type CropFraction } from "./prepare-image";
import { markReadEnded, markReadStarted } from "./sentinel";
import { ExpiryPrompt, MaxReplyTokens } from "./prompt";
import type { DateOrder, ReadResult, SmartDateModelId } from "./types";

/** Loading the model into memory (D5). */
export const DefaultLoadTimeoutMs = 30_000;
/** Generating the reply, after loading (D5). */
export const DefaultReadTimeoutMs = 20_000;
/**
 * How long a stopped run gets to wind down. `stop()` returned promptly in
 * Phase 0; this only bounds the wait if it ever does not.
 */
const StopGraceMs = 5_000;

export type ReadOptions = {
  modelId: SmartDateModelId;
  /** The camera frame, as fractions of the photo. Omit to send it whole. */
  crop?: CropFraction;
  /** Aborts the read: Retake, or the capture screen closing. */
  signal?: AbortSignal;
  loadTimeoutMs?: number;
  readTimeoutMs?: number;
  /** Defaults to the device locale's order (D10). */
  dateOrder?: DateOrder;
  /** Defaults to now; injected by tests. */
  today?: Date;
};

// One read at a time (D5): the phone has memory for one model, once.
let busy = false;

/**
 * True while a read runs, and also while an abandoned one (timed out or
 * cancelled) is still winding down, so the UI can hold Retake until then.
 */
export function isReadingExpiryDate(): boolean {
  return busy;
}

/**
 * The single entry point for reading an expiry date from a photo (D7).
 *
 * Crops and shrinks the photo, loads the model, asks it to copy the text near
 * the date, and parses that text. Never throws: every failure becomes an
 * `error` result. Never downloads: a missing model is `model-missing` (D2).
 *
 * Each read gets a fresh chat session and disposes it afterwards: a session
 * keeps every earlier photo and re-sends them all on each turn (Phase 0).
 *
 * Files: the caller's photo is never touched. The cropped copy is returned as
 * `imageUri` for the confirm screen, and the caller deletes it; on errors it
 * is deleted here.
 */
export async function readExpiryDate(
  imageUri: string,
  options: ReadOptions,
): Promise<ReadResult> {
  if (busy) return { kind: "error", reason: "busy" };
  busy = true;

  let windingDown: Promise<unknown> | null = null;
  let previewUri: string | null = null;
  let keepPreview = false;
  let session: LLMChatSession | null = null;
  // For the crash sentinel (D6): set once the model starts loading.
  let sentinelOutcome: "completed" | "timeout" | "other" | null = null;

  try {
    const { signal } = options;
    if (signal?.aborted) return { kind: "error", reason: "cancelled" };

    if (!(await isModelDownloaded(options.modelId))) {
      return { kind: "error", reason: "model-missing" };
    }

    const prepared = await prepareImage(imageUri, { crop: options.crop });
    previewUri = prepared.previewUri;
    if (signal?.aborted) return { kind: "error", reason: "cancelled" };

    // A cache hit: the files were just checked, so this returns their paths.
    const files = await download(modelConfig(options.modelId));

    // From here the model uses real memory: a kill now counts (D6).
    markReadStarted(options.modelId);
    sentinelOutcome = "other";

    const loadStart = Date.now();
    const loading = createLLMChatSession(files, {
      generationConfig: { maxNewTokens: MaxReplyTokens, temperature: 0 },
    });
    const loaded = await settle(
      loading,
      options.loadTimeoutMs ?? DefaultLoadTimeoutMs,
      signal,
    );
    if (loaded.kind !== "done") {
      // Loading cannot be interrupted; free the model once it arrives.
      windingDown = loading.then(
        (late) => late.dispose(),
        () => {},
      );
      if (loaded.kind === "timeout") sentinelOutcome = "timeout";
      return stopped(loaded.kind);
    }
    session = loaded.value;
    const lastLoadMs = Date.now() - loadStart;

    const readStart = Date.now();
    const turn = session.sendMessage([
      { kind: "image", image: prepared.image },
      ExpiryPrompt,
    ]);
    const read = await settle(
      turn,
      options.readTimeoutMs ?? DefaultReadTimeoutMs,
      signal,
    );
    if (read.kind !== "done") {
      session.stop();
      const ended = await settle(turn, StopGraceMs);
      if (ended.kind !== "done") {
        // Still generating: dispose when it finally ends, not under it.
        const running = session;
        session = null;
        windingDown = turn.then(
          () => running.dispose(),
          () => running.dispose(),
        );
      }
      if (read.kind === "timeout") sentinelOutcome = "timeout";
      return stopped(read.kind);
    }

    sentinelOutcome = "completed";
    // Shown in Settings and the Labs screen (Phase 5).
    updateHealth({ lastLoadMs, lastReadMs: Date.now() - readStart });

    const raw = replyText(read.value);
    const parsed = parseResponse(raw, {
      order: options.dateOrder ?? deviceDateOrder(),
      today: options.today ?? new Date(),
    });
    keepPreview = true;
    return { ...parsed, raw, imageUri: prepared.previewUri };
  } catch (error) {
    return {
      kind: "error",
      reason: "failed",
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    session?.dispose();
    if (previewUri && !keepPreview) deleteQuietly(previewUri);
    // An abandoned run still holds the model's memory until it winds down,
    // so the sentinel mark stays until then too.
    const finish = () => {
      if (sentinelOutcome) markReadEnded(sentinelOutcome);
      busy = false;
    };
    if (windingDown) {
      void windingDown.finally(finish);
    } else {
      finish();
    }
  }
}

type Settled<T> =
  { kind: "done"; value: T } | { kind: "timeout" } | { kind: "cancelled" };

/**
 * Waits for `promise`, a timeout, or an abort, whichever comes first. A
 * rejection is rethrown, so it becomes a `failed` result.
 */
function settle<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Settled<T>> {
  return new Promise((resolve, reject) => {
    const onAbort = () => finish({ kind: "cancelled" });
    const timer = setTimeout(() => finish({ kind: "timeout" }), timeoutMs);
    function finish(result: Settled<T>) {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    }
    if (signal?.aborted) return finish({ kind: "cancelled" });
    signal?.addEventListener("abort", onAbort);
    promise.then(
      (value) => finish({ kind: "done", value }),
      (error: unknown) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

function stopped(kind: "timeout" | "cancelled"): ReadResult {
  return { kind: "error", reason: kind };
}

/** The assistant's reply from a finished turn. */
function replyText(turn: LLMChatTurnResult): string {
  const reply = [...turn.messages]
    .reverse()
    .find((message) => message.role === "assistant");
  const content = reply?.content ?? "";
  return typeof content === "string"
    ? content
    : content
        .filter((part): part is string => typeof part === "string")
        .join("");
}

function deleteQuietly(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Already gone, or the cache was cleared: nothing to do.
  }
}
