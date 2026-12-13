/**
 * The entry only puts the boot map on screen and then loads the app: the
 * app's bundle takes several hundred milliseconds to download and start, the
 * boot map (MapLibre and a background style) a fraction of that. The app's
 * map takes over once it has drawn the same tiles, see
 * `@carma-mapping/engines/maplibre/boot`.
 *
 * Nothing else belongs here: every static import of this module is loaded
 * before the first map can show.
 */
import {
  preloadTilesRuntimes,
  startBootMap,
  whenBootMapSettled,
} from "@carma-mapping/engines/maplibre/boot";

import { isThreeDStartHash } from "./boot/boot-3d-start";
import { bootMapOptions } from "./boot/boot-map-config";

/**
 * Starting the app blocks the main thread for several hundred milliseconds,
 * so it waits until the boot map has drawn its view, at most this long.
 */
const APP_START_MAX_WAIT_MS = 1500;

startBootMap(bootMapOptions);
// A 3D start draws tilesets; their runtimes are not part of the app bundle
// and download alongside it instead of after it.
if (isThreeDStartHash()) preloadTilesRuntimes();
void whenBootMapSettled(APP_START_MAX_WAIT_MS).then(() => import("./app-main"));
