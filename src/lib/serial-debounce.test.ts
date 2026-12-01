import { createSerialDebounce } from "./serial-debounce";

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

/** A task that stays in flight until `finish` is called. */
function controllableTask() {
  const finishers: (() => void)[] = [];
  const task = jest.fn(
    () => new Promise<void>((resolve) => finishers.push(resolve)),
  );
  return {
    task,
    finish: async () => {
      finishers.shift()?.();
      // Let the `finally` block and any follow-up run start.
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

describe("createSerialDebounce", () => {
  it("collapses a burst of calls into one run", async () => {
    const task = jest.fn().mockResolvedValue(undefined);
    const trigger = createSerialDebounce(task, 500);

    trigger();
    trigger();
    trigger();
    await jest.advanceTimersByTimeAsync(500);

    expect(task).toHaveBeenCalledTimes(1);
  });

  it("waits for the delay after the last call", async () => {
    const task = jest.fn().mockResolvedValue(undefined);
    const trigger = createSerialDebounce(task, 500);

    trigger();
    await jest.advanceTimersByTimeAsync(400);
    trigger();
    await jest.advanceTimersByTimeAsync(400);
    expect(task).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(100);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("never overlaps runs, and queues one follow-up", async () => {
    const { task, finish } = controllableTask();
    const trigger = createSerialDebounce(task, 500);

    trigger();
    await jest.advanceTimersByTimeAsync(500);
    expect(task).toHaveBeenCalledTimes(1);

    // Two more debounced calls land while the first run is still in flight.
    trigger();
    await jest.advanceTimersByTimeAsync(500);
    trigger();
    await jest.advanceTimersByTimeAsync(500);
    expect(task).toHaveBeenCalledTimes(1);

    await finish();
    expect(task).toHaveBeenCalledTimes(2);

    await finish();
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("reports a failed run and keeps working", async () => {
    const error = new Error("boom");
    const task = jest
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValue(undefined);
    const onError = jest.fn();
    const trigger = createSerialDebounce(task, 500, onError);

    trigger();
    await jest.advanceTimersByTimeAsync(500);
    expect(onError).toHaveBeenCalledWith(error);

    trigger();
    await jest.advanceTimersByTimeAsync(500);
    expect(task).toHaveBeenCalledTimes(2);
  });
});
