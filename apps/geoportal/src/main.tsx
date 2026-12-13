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
import { startBootMap } from "@carma-mapping/engines/maplibre/boot";

import { bootMapOptions } from "./boot/boot-map-config";

// requested first, so the app's chunks are on the wire while the boot map
// sets itself up
void import("./app-main");

startBootMap(bootMapOptions);
