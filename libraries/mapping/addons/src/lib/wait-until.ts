const POLL_MS = 100;

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Polls until `holds` is true, for code outside React that waits for a render
 * or for data the page is loading. False when that takes longer than
 * `patienceMs`. With `steadyMs` it has to stay true that long, for a state
 * that is only settled once nothing moves any more.
 */
export const waitUntil = async (
  holds: () => boolean,
  { patienceMs, steadyMs = 0 }: { patienceMs: number; steadyMs?: number }
): Promise<boolean> => {
  const deadline = Date.now() + patienceMs;
  let since: number | undefined;
  for (;;) {
    const now = Date.now();
    since = holds() ? since ?? now : undefined;
    if (since !== undefined && now - since >= steadyMs) {
      return true;
    }
    if (now >= deadline) {
      return false;
    }
    await sleep(POLL_MS);
  }
};
