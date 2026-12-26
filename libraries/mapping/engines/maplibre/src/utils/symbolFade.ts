import type { Map as MaplibreMap } from "maplibre-gl";

type MapWithSymbolFade = MaplibreMap & { _fadeDuration: number };

/** How long labels and icons fade in and out, in ms. */
export const getSymbolFadeDuration = (map: MaplibreMap): number =>
  (map as MapWithSymbolFade)._fadeDuration;

/**
 * Changes how long labels and icons fade in and out, in ms, on a running map.
 * MapLibre takes this only as the `fadeDuration` option when the map is
 * created; this writes the field that option is stored in. The next frame
 * uses it.
 *
 * The fade has a price beyond the animation: after every frame MapLibre keeps
 * drawing for the fade time, then places labels and icons again, whether or
 * not any are shown. So every outside request for a frame (an animation step,
 * a tile load) costs about 300 ms of frames, and a few requests per second
 * keep the map drawing nonstop. With 0 a request costs one frame; labels and
 * icons appear and disappear without fading, and their placement runs in full
 * on every frame that is drawn.
 */
export const setSymbolFadeDuration = (map: MaplibreMap, ms: number): void => {
  (map as MapWithSymbolFade)._fadeDuration = ms;
};
