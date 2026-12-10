import { styleFetchInit } from "./forcedCache";

export const STYLE_RESOURCE_TIMEOUT_MS = 5_000;

/** how often the deadline counts the time spent waiting */
const DEADLINE_TICK_MS = 250;
/** how late a tick may fire and still count as time the page could run */
const DEADLINE_LATE_TOLERANCE_MS = 100;

/**
 * Calls `onExpire` once `budgetMs` of waiting have passed while the page
 * could run. A tick that fires late means the main thread was blocked (a long
 * task, a hidden tab): the request kept going meanwhile and its answer waits
 * behind the block, so that stretch does not count. A single timer would fire
 * the moment a block of more than `budgetMs` ends, before the answer that
 * arrived meanwhile is read, and every style of the stack would be skipped.
 *
 * Returns the cancel function.
 */
export const startRunningDeadline = (
  budgetMs: number,
  onExpire: () => void
): (() => void) => {
  let spent = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    const delay = Math.min(DEADLINE_TICK_MS, budgetMs - spent);
    const scheduledAt = performance.now();
    timer = setTimeout(() => {
      const late =
        performance.now() - scheduledAt > delay + DEADLINE_LATE_TOLERANCE_MS;
      if (!late) {
        spent += delay;
      }
      if (spent >= budgetMs) {
        onExpire();
        return;
      }
      schedule();
    }, delay);
  };
  schedule();
  return () => clearTimeout(timer);
};

/** Bound both the connection and body read so a style cannot hold up the map. */
export const fetchStyleResource = async <T>(
  url: string,
  read: (response: Response) => Promise<T>
): Promise<T> => {
  const controller = new AbortController();
  let cancelDeadline: (() => void) | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    cancelDeadline = startRunningDeadline(STYLE_RESOURCE_TIMEOUT_MS, () => {
      reject(
        new Error(
          `Style resource timed out after ${STYLE_RESOURCE_TIMEOUT_MS} ms: ${url}`
        )
      );
      controller.abort();
    });
  });

  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, {
          ...styleFetchInit(),
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(
            `${response.status} ${response.statusText} for ${url}`
          );
        }
        return read(response);
      })(),
      deadline,
    ]);
  } finally {
    // A completed resource must not leave a timer or get aborted later.
    cancelDeadline?.();
  }
};
