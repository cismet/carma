import { useCallback, useSyncExternalStore } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

/**
 * Whether a map draws three.js geometry, and with which runtime parameters,
 * published per map instance.
 *
 * Which layers are 3D is decided by the style: a layer whose metadata carries
 * `carmaConf.3d` is picked up by `LibreMap` and handed to the three.js engine.
 * Whether that happens at all is decided by the host, through the
 * `threeRuntimeParams` prop, and only `LibreMap` ever sees it.
 *
 * A second view of the same content therefore has no way to tell whether the
 * map it is mirroring shows buildings or a flat footprint, and building a
 * comparison panel without that prop silently drops the third dimension no
 * matter what the layer declares. So the map publishes it, in the same shape
 * `mapLayers` publishes the layer list: a `WeakMap` keyed by the instance plus
 * a `useSyncExternalStore` hook.
 *
 * A mirror, not a source. Writing here changes nothing on the map; `LibreMap`
 * stays the only writer.
 */

export type ThreeRuntimeParams = Record<string, number | string>;

type Entry = {
  params: ThreeRuntimeParams | undefined;
  /** see `setMapThreeColorField`; keyed by owner layer, `ANY_OWNER` for none */
  colorFields: Map<string, string>;
  listeners: Set<() => void>;
};

const entries = new WeakMap<MaplibreMap, Entry>();

/**
 * Entry-wise, because a host is not obliged to memoize the object. A host that
 * rebuilds an equal record every render would otherwise notify every render,
 * and keeping the first object as the snapshot is what lets
 * `useSyncExternalStore` bail out instead of re-rendering every consumer.
 */
const isSameParams = (
  a: ThreeRuntimeParams | undefined,
  b: ThreeRuntimeParams | undefined
): boolean => {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key] === b[key])
  );
};

const entryOf = (map: MaplibreMap): Entry => {
  const existing = entries.get(map);
  if (existing) {
    return existing;
  }
  const entry: Entry = {
    params: undefined,
    colorFields: new Map(),
    listeners: new Set(),
  };
  entries.set(map, entry);
  return entry;
};

/** Called by `LibreMap` at construction and whenever the prop changes. */
export const publishMapThreeRuntimeParams = (
  map: MaplibreMap,
  params: ThreeRuntimeParams | undefined
) => {
  const entry = entryOf(map);
  if (isSameParams(entry.params, params)) {
    return;
  }
  entry.params = params;
  for (const listener of entry.listeners) {
    listener();
  }
};

/** `undefined` when the map draws no three.js geometry at all. */
export const getMapThreeRuntimeParams = (
  map: MaplibreMap | null
): ThreeRuntimeParams | undefined =>
  map ? entries.get(map)?.params : undefined;

export const subscribeMapThreeRuntimeParams = (
  map: MaplibreMap,
  listener: () => void
) => {
  const entry = entryOf(map);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
};

const NO_MAP_SUBSCRIBE = () => () => undefined;

export const useMapThreeRuntimeParams = (
  map: MaplibreMap | null
): ThreeRuntimeParams | undefined => {
  const subscribe = useCallback(
    (listener: () => void) =>
      map ? subscribeMapThreeRuntimeParams(map, listener) : NO_MAP_SUBSCRIBE(),
    [map]
  );
  const getSnapshot = useCallback(() => getMapThreeRuntimeParams(map), [map]);
  return useSyncExternalStore(subscribe, getSnapshot);
};

/** The key of a series that belongs to no layer: it recolours every layer. */
const ANY_OWNER = "";

/**
 * The feature property the 3D layer paints its crowns by, while a time series
 * steps through per-feature colour columns (e.g. one per year). Undefined: the
 * style's own `colorField` stands.
 *
 * Scoped to the layer bar entry that runs the series (`ownerLayerId`): only
 * the crowns from that entry's style follow it, so a second tree layer without
 * those columns keeps its own colours. A series without an owner reaches every
 * layer that has no series of its own.
 *
 * Written by the time-slider addon, not by `LibreMap`, and read by
 * `ThreeLayerManager`, which rebuilds the crowns when it changes. It shares the
 * listener set of the runtime params above; each hook compares its own snapshot.
 */
export const setMapThreeColorField = (
  map: MaplibreMap,
  colorField: string | undefined,
  ownerLayerId?: string
) => {
  const entry = entryOf(map);
  const key = ownerLayerId ?? ANY_OWNER;
  if (entry.colorFields.get(key) === colorField) {
    return;
  }
  if (colorField === undefined) {
    entry.colorFields.delete(key);
  } else {
    entry.colorFields.set(key, colorField);
  }
  for (const listener of entry.listeners) {
    listener();
  }
};

/** The colour field for the crowns of `ownerLayerId`'s style, see above. */
export const getMapThreeColorField = (
  map: MaplibreMap | null,
  ownerLayerId?: string
): string | undefined => {
  const colorFields = map ? entries.get(map)?.colorFields : undefined;
  if (!colorFields) {
    return undefined;
  }
  return (
    (ownerLayerId === undefined ? undefined : colorFields.get(ownerLayerId)) ??
    colorFields.get(ANY_OWNER)
  );
};

export const useMapThreeColorField = (
  map: MaplibreMap | null,
  ownerLayerId?: string
): string | undefined => {
  const subscribe = useCallback(
    (listener: () => void) =>
      map ? subscribeMapThreeRuntimeParams(map, listener) : NO_MAP_SUBSCRIBE(),
    [map]
  );
  const getSnapshot = useCallback(
    () => getMapThreeColorField(map, ownerLayerId),
    [map, ownerLayerId]
  );
  return useSyncExternalStore(subscribe, getSnapshot);
};
