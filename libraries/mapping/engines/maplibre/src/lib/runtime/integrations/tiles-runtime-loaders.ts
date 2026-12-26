/**
 * The tileset runtimes, loaded on first use.
 *
 * `three-tiles-runtime` and `point-tileset-runtime` bring 3d-tiles-renderer
 * and most of the three.js tile code, roughly 400 KB of the app's startup
 * chunk, and a 2D start never draws a tileset. The layer managers therefore
 * reach them only through these loaders, and the boot entry can start the
 * download early when the URL already says the map opens in 3D.
 *
 * Free of React and of static imports on purpose: the boot entry imports this
 * module, and everything it imports statically would delay the first map.
 */

export type ThreeTilesRuntimeModule = typeof import("./three-tiles-runtime");
export type PointTilesetRuntimeModule =
  typeof import("./point-tileset-runtime");

export type LazyModule<M> = {
  /** Starts the download once; later calls get the same promise. */
  load: () => Promise<M>;
  /** The module when it has arrived, else null. */
  peek: () => M | null;
};

const lazyModule = <M>(importer: () => Promise<M>): LazyModule<M> => {
  let pending: Promise<M> | null = null;
  let value: M | null = null;
  return {
    load: () =>
      (pending ??= importer().then((module) => {
        value = module;
        return module;
      })),
    peek: () => value,
  };
};

export const threeTilesRuntimeModule = lazyModule<ThreeTilesRuntimeModule>(
  () => import("./three-tiles-runtime")
);

export const pointTilesetRuntimeModule = lazyModule<PointTilesetRuntimeModule>(
  () => import("./point-tileset-runtime")
);

/** Starts both downloads, for a start that is known to draw tilesets. */
export const preloadTilesRuntimes = (): void => {
  void threeTilesRuntimeModule.load().catch(() => undefined);
  void pointTilesetRuntimeModule.load().catch(() => undefined);
};
