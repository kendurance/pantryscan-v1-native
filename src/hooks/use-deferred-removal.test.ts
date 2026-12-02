import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { UndoWindowMs, useDeferredRemoval } from "./use-deferred-removal";

import type { PantryItem } from "@/db/pantry";

const item: PantryItem = {
  id: 7,
  barcode: "1",
  name: "Milk",
  addedAt: "2026-01-01T00:00:00.000Z",
};

let appStateListener: ((state: AppStateStatus) => void) | undefined;

beforeEach(() => {
  jest.useFakeTimers();
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_type, listener) => {
      appStateListener = listener as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as unknown as ReturnType<
        typeof AppState.addEventListener
      >;
    });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  appStateListener = undefined;
});

describe("useDeferredRemoval", () => {
  it("hides the item, then commits once the window closes", async () => {
    const commit = jest.fn();
    const { result } = await renderHook(() => useDeferredRemoval(commit));

    await act(() => {
      result.current.scheduleRemoval(item);
    });
    expect(result.current.hiddenIds.has(item.id)).toBe(true);
    expect(commit).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTimeAsync(UndoWindowMs));
    expect(commit).toHaveBeenCalledWith(item, expect.any(Function));
  });

  it("keeps the item hidden until the commit settles", async () => {
    const commit = jest.fn();
    const { result } = await renderHook(() => useDeferredRemoval(commit));

    await act(() => {
      result.current.scheduleRemoval(item);
    });
    await act(() => jest.advanceTimersByTimeAsync(UndoWindowMs));
    expect(result.current.hiddenIds.has(item.id)).toBe(true);

    const onSettled = commit.mock.calls[0][1] as () => void;
    await act(() => onSettled());
    expect(result.current.hiddenIds.has(item.id)).toBe(false);
  });

  it("undo unhides the item and cancels the commit", async () => {
    const commit = jest.fn();
    const { result } = await renderHook(() => useDeferredRemoval(commit));

    let undo = () => {};
    await act(() => {
      undo = result.current.scheduleRemoval(item);
    });
    await act(() => undo());

    expect(result.current.hiddenIds.has(item.id)).toBe(false);
    await act(() => jest.advanceTimersByTimeAsync(UndoWindowMs));
    expect(commit).not.toHaveBeenCalled();
  });

  it("commits at once when the app goes to the background", async () => {
    const commit = jest.fn();
    const { result } = await renderHook(() => useDeferredRemoval(commit));

    await act(() => {
      result.current.scheduleRemoval(item);
    });
    await act(() => appStateListener?.("background"));

    expect(commit).toHaveBeenCalledTimes(1);
    // The window closing later must not delete it a second time.
    await act(() => jest.advanceTimersByTimeAsync(UndoWindowMs));
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("commits at once when the screen unmounts", async () => {
    const commit = jest.fn();
    const { result, unmount } = await renderHook(() =>
      useDeferredRemoval(commit),
    );

    await act(() => {
      result.current.scheduleRemoval(item);
    });
    await unmount();

    expect(commit).toHaveBeenCalledTimes(1);
  });
});
