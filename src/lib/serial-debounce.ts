/**
 * Wraps an async task so that bursts of calls run it once, and runs never
 * overlap.
 *
 * - Calls within `delayMs` of each other collapse into one run (the debounce).
 * - A call that lands while a run is in flight queues exactly one follow-up
 *   run after it, so the latest state is always applied, and never by two
 *   runs racing each other.
 *
 * A debounce alone is not enough for rescheduling reminders: a slow run can
 * still be awaiting when the next debounced call fires.
 *
 * Runs start from a timer, so nothing could await them: a failure goes to
 * `onError` rather than becoming an unhandled rejection.
 */
export function createSerialDebounce(
  task: () => Promise<void>,
  delayMs: number,
  onError?: (error: unknown) => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let queued = false;

  const run = async () => {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      await task();
    } catch (error) {
      onError?.(error);
    } finally {
      running = false;
      if (queued) {
        queued = false;
        void run();
      }
    }
  };

  return () => {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), delayMs);
  };
}
