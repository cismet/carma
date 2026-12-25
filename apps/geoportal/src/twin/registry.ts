import type { CarmaTwin } from "./types";

let activeTwin: CarmaTwin | undefined;

/**
 * Makes `twin` the instance this page is. Has to run before the first app
 * module is evaluated: the storage keys, the background and the routes are
 * read from it at module load.
 */
export const setCarmaTwin = (twin: CarmaTwin): void => {
  activeTwin = twin;
};

export const getCarmaTwin = (): CarmaTwin => {
  if (!activeTwin) {
    throw new Error(
      "[CARMA TWIN] no instance set. Call setCarmaTwin() before the app is imported, see twin/start.ts."
    );
  }
  return activeTwin;
};
