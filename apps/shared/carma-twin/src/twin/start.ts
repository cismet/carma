/**
 * Starts an instance: the boot map first, the app behind it. The app's bundle
 * takes several hundred milliseconds to download and start, the boot map
 * (MapLibre and a background style) a fraction of that. The app's map takes
 * over once it has drawn the same tiles, see
 * `@carma-mapping/engines/maplibre/boot`.
 *
 * On a reload the page already shows the last picture of the map (the inline
 * script `twin/first-paint.ts`). Then there is no boot map and nothing to wait
 * for: the app starts at once behind the picture.
 *
 * Every static import of this module and of the module calling it is loaded
 * before the first map can show, so an entry imports this function and its
 * `CarmaTwinBoot`, nothing else.
 */
import {
  coverWithPicture,
  getFirstPaint,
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

/** a picture that takes longer to come out of the cache is not waited for */
const PICTURE_MAX_WAIT_MS = 250;

const showStartView = async (boot: CarmaTwinBoot): Promise<void> => {
  const picture = await Promise.race([
    getFirstPaint()?.picture,
    new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), PICTURE_MAX_WAIT_MS)
    ),
  ]);
  if (picture) {
    document.getElementById("splash-loading")?.remove();
    coverWithPicture(picture);
    return;
  }
  // one that comes in after all must not lie over the boot map
  void getFirstPaint()?.picture.then((late) => late?.remove());
  startBootMap(bootMapOptions(boot));
  await whenBootMapSettled(APP_START_MAX_WAIT_MS);
};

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
  // A 3D start draws tilesets; their runtimes are not part of the app bundle
  // and download alongside it instead of after it.
  if (isThreeDStartHash()) preloadTilesRuntimes();
  // Browsers without native Temporal (Safari) load its polyfill during boot;
  // the shadow date code calls it synchronously once the app runs. A failed
  // load does not hold the app back, only the shadow tools then fail.
  const temporalReady = ensureTemporal().catch(() => undefined);
  void Promise.all([showStartView(boot), temporalReady]).then(loadApp);
};
