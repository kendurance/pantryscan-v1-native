import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import type { PantryItem } from "@/db/pantry";

/** How long the Undo offer stays open before the item is really deleted. */
export const UndoWindowMs = 5000;

type Commit = (item: PantryItem, onSettled: () => void) => void;

/**
 * Removal with a grace period.
 *
 * `scheduleRemoval` hides the item at once and returns an `undo` function. If
 * undo is not called within `UndoWindowMs`, `commit` runs the real delete
 * (and so cancels the reminder). The item stays hidden until that delete
 * settles, so it does not flash back in between.
 *
 * Pending removals are committed immediately if the app is backgrounded or
 * the screen unmounts. Otherwise a removal the user confirmed could silently
 * never happen if the app were closed during the window.
 */
export function useDeferredRemoval(commit: Commit) {
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const pending = useRef(
    new Map<number, { item: PantryItem; timer: ReturnType<typeof setTimeout> }>(),
  );

  // Always call the latest `commit`, without restarting timers when it changes.
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  const unhide = useCallback((id: number) => {
    setHiddenIds((previous) => {
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  }, []);

  const commitNow = useCallback(
    (id: number) => {
      const entry = pending.current.get(id);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.current.delete(id);
      commitRef.current(entry.item, () => unhide(id));
    },
    [unhide],
  );

  const scheduleRemoval = useCallback(
    (item: PantryItem) => {
      setHiddenIds((previous) => new Set(previous).add(item.id));
      pending.current.set(item.id, {
        item,
        timer: setTimeout(() => commitNow(item.id), UndoWindowMs),
      });

      return function undo() {
        const entry = pending.current.get(item.id);
        // Already committed (the window closed, or the app was backgrounded).
        if (!entry) return;
        clearTimeout(entry.timer);
        pending.current.delete(item.id);
        unhide(item.id);
      };
    },
    [commitNow, unhide],
  );

  useEffect(() => {
    const commitAll = () => {
      [...pending.current.keys()].forEach(commitNow);
    };
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") commitAll();
    });
    return () => {
      subscription.remove();
      commitAll();
    };
  }, [commitNow]);

  return { hiddenIds, scheduleRemoval };
}
