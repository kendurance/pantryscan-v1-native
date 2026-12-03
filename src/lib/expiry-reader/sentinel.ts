import { getPreferences, setPreference } from "@/lib/preferences";

import { getHealth, updateHealth, type SmartDateNotice } from "./health";
import { deleteModelFiles } from "./model-files";
import type { SmartDateModelId } from "./types";

/**
 * The crash sentinel (D6). A model too big for the phone gets the app killed
 * by the OS mid-read, with no error to catch. So a mark is saved before each
 * read and cleared after it; a mark still there at the next launch means the
 * app died mid-read. Two such reads in a row step the feature down.
 *
 * Only foreground kills count: the mark is cleared when the app goes to the
 * background (the user swiping it away, or the OS reclaiming a background
 * app, says nothing about memory) and saved again if it comes back while the
 * read still runs.
 */

/** Unfinished reads in a row that step the feature down. */
export const StepDownAfter = 2;
/** Timed-out reads in a row after which Settings suggests a change. */
export const SuggestAfterSlow = 3;

/** The read in progress, kept in memory to restore the mark on return. */
let running: { modelId: SmartDateModelId; startedAt: number } | null = null;
let inBackground = false;

/** Call just before the model loads. */
export function markReadStarted(modelId: SmartDateModelId): void {
  running = { modelId, startedAt: Date.now() };
  if (!inBackground) updateHealth({ inFlight: running });
  // Development builds: lets a manual test force-stop the app mid-read.
  if (__DEV__) console.info(`[smart-date] read started (${modelId})`);
}

/**
 * Call when the read is over, however it ended. `outcome` says how:
 * `completed` (the model answered), `timeout`, or `other` (cancelled or
 * failed before the model could answer, which says nothing about this phone).
 */
export function markReadEnded(
  outcome: "completed" | "timeout" | "other",
): void {
  running = null;
  const { consecutiveSlow } = getHealth();
  updateHealth({
    inFlight: null,
    ...(outcome === "completed" && {
      consecutiveUnfinished: 0,
      consecutiveSlow: 0,
    }),
    ...(outcome === "timeout" && { consecutiveSlow: consecutiveSlow + 1 }),
  });
}

/** Wire to AppState changes (native only). */
export function handleAppStateChange(state: string): void {
  if (state === "background") {
    inBackground = true;
    if (getHealth().inFlight) updateHealth({ inFlight: null });
  } else if (state === "active") {
    inBackground = false;
    if (running) updateHealth({ inFlight: running });
  }
}

/**
 * Run once at launch, before anything reads. Counts a read the app died in,
 * and steps the feature down at `StepDownAfter`: Enhanced to Standard
 * (deleting Enhanced, as only one model is kept), Standard to off. The
 * notice is saved for `takeNotice`. Returns what happened.
 */
export function checkUnfinishedRead(): SmartDateNotice | "counted" | "none" {
  const health = getHealth();
  if (!health.inFlight) return "none";

  // Died testing the new model of a switch (Phase 5): that says nothing
  // about the model in use, so nothing is counted. The switch itself rolls
  // back at launch (recoverSwitch), and the user is told once.
  const pending = health.pendingSwitch;
  if (
    pending &&
    health.inFlight.modelId === pending.to &&
    getPreferences().smartDateModel === pending.from
  ) {
    updateHealth({ inFlight: null, notice: "test-crashed" });
    return "test-crashed";
  }

  const unfinished = health.consecutiveUnfinished + 1;
  if (unfinished < StepDownAfter) {
    updateHealth({ inFlight: null, consecutiveUnfinished: unfinished });
    return "counted";
  }

  // The counter is per model, so it starts over after the change.
  const notice: SmartDateNotice =
    getPreferences().smartDateModel === "enhanced"
      ? "stepped-down"
      : "turned-off";
  updateHealth({
    inFlight: null,
    consecutiveUnfinished: 0,
    consecutiveSlow: 0,
    notice,
  });
  if (notice === "stepped-down") {
    setPreference("smartDateModel", "standard");
    deleteModelFiles("enhanced").catch(() => {
      // Left for "Delete all models" in Settings.
    });
  } else {
    setPreference("smartDateReading", false);
  }
  return notice;
}

/** The message for a step-down, once: later calls return null. */
export function takeNotice(): { title: string; message: string } | null {
  const { notice } = getHealth();
  if (!notice) return null;
  updateHealth({ notice: null });
  if (notice === "test-crashed") {
    return {
      title: "Kept the Standard model",
      message:
        "The Enhanced model closed the app while it was being tested on this phone, so PantryScan stayed on the Standard model.",
    };
  }
  return notice === "stepped-down"
    ? {
        title: "Switched to the Standard model",
        message:
          "The Enhanced model closed the app on this phone, so smart date reading now uses the Standard model. The Enhanced download was deleted to free space.",
      }
    : {
        title: "Smart date reading turned off",
        message:
          "Smart date reading was turned off because it closed the app on this phone. You can try again in Settings.",
      };
}

/** True when Settings should suggest Standard or turning the feature off. */
export function shouldSuggestChange(): boolean {
  return getHealth().consecutiveSlow >= SuggestAfterSlow;
}

/** Test-only: forget the in-memory state. */
export function resetSentinelForTests(): void {
  running = null;
  inBackground = false;
}
