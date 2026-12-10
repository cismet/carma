import { afterEach, describe, expect, it, vi } from "vitest";

import { startRunningDeadline } from "./fetch-style-resource";

/** a long task: nothing else on the page runs meanwhile */
const blockMainThread = (ms: number) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // frozen
  }
};

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("startRunningDeadline", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not count a frozen page against the budget", async () => {
    const onExpire = vi.fn();
    startRunningDeadline(100, onExpire);
    // longer than the whole budget, like the Schwebebahn fleet being rebuilt
    blockMainThread(400);
    // an answer that arrived during the freeze is read in the next task; the
    // deadline must not have fired before it
    await nextTask();
    expect(onExpire).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onExpire).toHaveBeenCalledTimes(1), {
      timeout: 2_000,
    });
  });

  it("expires after the budget on a page that runs", () => {
    vi.useFakeTimers();
    const onExpire = vi.fn();
    startRunningDeadline(1_000, onExpire);
    vi.advanceTimersByTime(999);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves no timer once cancelled", () => {
    vi.useFakeTimers();
    const onExpire = vi.fn();
    const cancel = startRunningDeadline(1_000, onExpire);
    vi.advanceTimersByTime(300);
    cancel();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(2_000);
    expect(onExpire).not.toHaveBeenCalled();
  });
});
