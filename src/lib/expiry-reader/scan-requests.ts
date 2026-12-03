/**
 * How the scan-date screen hands its result back to the date field that
 * opened it.
 *
 * Only `ExpiryDateField` opens the screen, so this is the one mechanism: the
 * field makes a request id and passes it as a route param; the screen stores
 * its outcome under that id just before closing; the field takes it when its
 * screen is focused again. Kept in memory only: an outcome nobody takes (the
 * app was killed) is simply lost, and the user scans again.
 */

export type ScanOutcome =
  /** The user confirmed a date: set it. */
  | { kind: "date"; date: string }
  /** The read was close: open the date picker on this date. */
  | { kind: "adjust"; date: string }
  /** No usable read: open the date picker as it opens today. */
  | { kind: "pick" };

const outcomes = new Map<string, ScanOutcome>();
let counter = 0;

export function newScanRequestId(): string {
  counter += 1;
  return `scan-${Date.now()}-${counter}`;
}

export function setScanOutcome(requestId: string, outcome: ScanOutcome): void {
  outcomes.set(requestId, outcome);
}

/** Returns the outcome once, then forgets it. */
export function takeScanOutcome(requestId: string): ScanOutcome | undefined {
  const outcome = outcomes.get(requestId);
  outcomes.delete(requestId);
  return outcome;
}
