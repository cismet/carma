/**
 * Starts an instance: the boot map first, the app behind it. The app's bundle
 * takes several hundred milliseconds to download and start, the boot map
 * (MapLibre and a background style) a fraction of that. The app's map takes
 * over once it has drawn the same tiles, see
 * `@carma-mapping/engines/maplibre/boot`.
 *
 * Every static import of this module and of the module calling it is loaded
 * before the first map can show, so an entry imports this function and its
 * `CarmaTwinBoot`, nothing else.
 */
import {
  preloadTilesRuntimes,
  startBootMap,
  whenBootMapSettled,
} from "@carma-mapping/engines/maplibre/boot";
import { ensureTemporal } from "@carma-commons/utils/temporal";

import { isThreeDStartHash } from "../boot/boot-3d-start";
import { bootMapOptions } from "../boot/boot-map-config";
import type { CarmaTwinBoot } from "./types";

/**
 * Starting the app blocks the main thread for several hundred milliseconds,
 * so it waits until the boot map has drawn its view, at most this long.
 */
const APP_START_MAX_WAIT_MS = 1500;

export type StartCarmaTwinOptions = {
  boot: CarmaTwinBoot;
  /**
   * Imports the module that calls `setCarmaTwin` and then loads the app:
   *
   *     import "./install";      // setCarmaTwin(myCity)
   *     import "@carma-twin/app";
   *
   * One dynamic import for both, so the browser fetches all chunks at once.
   */
  loadApp: () => Promise<unknown>;
};

export const startCarmaTwin = ({ boot, loadApp }: StartCarmaTwinOptions) => {
  startBootMap(bootMapOptions(boot));
  // A 3D start draws tilesets; their runtimes are not part of the app bundle
  // and download alongside it instead of after it.
  if (isThreeDStartHash()) preloadTilesRuntimes();
  // Browsers without native Temporal (Safari) load its polyfill during boot;
  // the shadow date code calls it synchronously once the app runs. A failed
  // load does not hold the app back, only the shadow tools then fail.
  const temporalReady = ensureTemporal().catch(() => undefined);
  void Promise.all([
    whenBootMapSettled(APP_START_MAX_WAIT_MS),
    temporalReady,
  ]).then(loadApp);
};
