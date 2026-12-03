import { setPreference } from "@/lib/preferences";

import { getHealth, updateHealth } from "./health";

/**
 * The crash sentinel (D6). A model too big for the phone gets the app killed
 * by the OS mid-read, with no error to catch. So a mark is saved before each
 * read and cleared after it; a mark still there at the next launch means the
 * app died mid-read. Two such reads in a row turn the feature off.
 *
 * Only foreground kills count: the mark is cleared when the app goes to the
 * background (the user swiping it away, or the OS reclaiming a background
 * app, says nothing about memory) and saved again if it comes back while the
 * read still runs.
 */

/** Unfinished reads in a row that turn the feature off. */
export const StepDownAfter = 2;
/** Timed-out reads in a row after which Settings suggests a change. */
export const SuggestAfterSlow = 3;

/** The read in progress, kept in memory to restore the mark on return. */
let running: { startedAt: number } | null = null;
let inBackground = false;

/** Call just before the model loads. */
export function markReadStarted(): void {
  running = { startedAt: Date.now() };
  if (!inBackground) updateHealth({ inFlight: running });
  // Development builds: lets a manual test force-stop the app mid-read.
  if (__DEV__) console.info("[smart-date] read started");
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
 * and turns the feature off at `StepDownAfter` (the model stays on disk, for
 * the user to delete or try again). The notice is saved for `takeNotice`.
 * Returns what happened.
 */
export function checkUnfinishedRead(): "turned-off" | "counted" | "none" {
  const health = getHealth();
  if (!health.inFlight) return "none";

  const unfinished = health.consecutiveUnfinished + 1;
  if (unfinished < StepDownAfter) {
    updateHealth({ inFlight: null, consecutiveUnfinished: unfinished });
    return "counted";
  }

  // Starts over, in case the user turns it back on.
  updateHealth({
    inFlight: null,
    consecutiveUnfinished: 0,
    consecutiveSlow: 0,
    notice: "turned-off",
  });
  setPreference("smartDateReading", false);
  return "turned-off";
}

/** The message for a step-down, once: later calls return null. */
export function takeNotice(): { title: string; message: string } | null {
  const { notice } = getHealth();
  if (!notice) return null;
  updateHealth({ notice: null });
  return {
    title: "Smart date reading turned off",
    message:
      "Smart date reading was turned off because it closed the app on this phone. You can try again in Settings.",
  };
}

/** True when Settings should suggest turning the feature off. */
export function shouldSuggestChange(): boolean {
  return getHealth().consecutiveSlow >= SuggestAfterSlow;
}

/** Test-only: forget the in-memory state. */
export function resetSentinelForTests(): void {
  running = null;
  inBackground = false;
}
