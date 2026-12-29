import maplibregl from "maplibre-gl";

/** MapLibre's `ResourceType.SpriteImage`; the enum is not exported */
const SPRITE_IMAGE = "SpriteImage";

/** the regular limit while the queue is open, undefined otherwise */
let regularLimit: number | undefined;

/**
 * MapLibre loads all images of a page through one queue, 16 at a time, first
 * come first served: raster tiles as well as sprite sheets. The background
 * starts before the data layers are composed, so its tiles take all 16 slots.
 * When that tile server hangs, the sprite sheet of the data layers never gets
 * its turn, and without it MapLibre holds back every tile of a layer with
 * icons: no POIs, and a loading box that stays.
 *
 * Called from `transformRequest`, which MapLibre runs right before it queues
 * the image. For a sprite sheet the queue is opened until the end of the
 * current task, so the sheet starts at once. Tiles waiting in front of it
 * start as well; the browser still limits the connections per host.
 */
export const letSpriteImagesPassTheQueue = (resourceType?: string): void => {
  if (resourceType !== SPRITE_IMAGE || regularLimit !== undefined) {
    return;
  }
  regularLimit = maplibregl.getMaxParallelImageRequests();
  maplibregl.setMaxParallelImageRequests(Number.MAX_SAFE_INTEGER);
  // all sheets of a style are queued in one synchronous loop
  queueMicrotask(() => {
    if (regularLimit !== undefined) {
      maplibregl.setMaxParallelImageRequests(regularLimit);
      regularLimit = undefined;
    }
  });
};
