import type { Item } from "@carma-mapping/layers";

/** a slow service must not hold the caller longer than this */
const PATIENCE_MS = 10_000;
/** the catalog is put together shortly after the last service has answered */
const GRACE_MS = 1_000;
const POLL_MS = 100;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * The catalog item `find` looks for, waiting for it while the catalog is
 * still loading. Right after the page opened the catalog is empty, and without
 * the wait every id would look like an unknown one. `undefined` at once when
 * nothing was loading to begin with.
 */
export const waitForCatalogItem = async (
  find: () => Item | undefined,
  isLoading: () => boolean
): Promise<Item | undefined> => {
  let item = find();
  if (item || !isLoading()) {
    return item;
  }
  const deadline = Date.now() + PATIENCE_MS;
  let lastLoading = Date.now();
  while (Date.now() < deadline && Date.now() - lastLoading < GRACE_MS) {
    await sleep(POLL_MS);
    item = find();
    if (item) {
      return item;
    }
    if (isLoading()) {
      lastLoading = Date.now();
    }
  }
  return undefined;
};
