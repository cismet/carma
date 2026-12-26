import type { Map as MaplibreMap, StyleSpecification } from "maplibre-gl";

import { getMapLibreLayerOpacityProperties } from "../runtime/integrations/map-style-layer-suppression";

// ─────────────────────────────────────────────────────────────
//  Baked ground shadows wait for their buildings.
//
//  A building style with baked lighting brings its ground shadows as plain 2D
//  layers. Vector tiles arrive long before the tileset's buildings, so the
//  shadows lay on empty ground for a while. Until the tileset has drawn its
//  buildings, the map gets those layers at zero opacity; once it has, the
//  composed opacity is set back and MapLibre fades them in.
// ─────────────────────────────────────────────────────────────

type StyleLayer = StyleSpecification["layers"][number];

type TilesetMetadata = {
  renderMode?: unknown;
  tilesetUrl?: unknown;
  bakedLighting?: unknown;
};

const readCarmaConf = (
  layer: StyleLayer
): (Record<string, unknown> & { "3d"?: TilesetMetadata }) | undefined =>
  (layer.metadata as { carmaConf?: Record<string, unknown> } | undefined)
    ?.carmaConf;

/** The style a merged layer came from; a style used alone has none. */
const readStyleGroup = (layer: StyleLayer): unknown =>
  (layer.metadata as Record<string, unknown> | undefined)?.["layer-id"];

/** The tileset a carrier layer names, when its lighting is baked. */
const readBakedTilesetUrl = (layer: StyleLayer): string | undefined => {
  const tileset = readCarmaConf(layer)?.["3d"];
  return tileset?.renderMode === "tiles3d" &&
    tileset.bakedLighting === true &&
    typeof tileset.tilesetUrl === "string"
    ? tileset.tilesetUrl
    : undefined;
};

/**
 * A 2D layer of a baked-lighting style, see `markBakedLightingStyle`. The
 * carrier declares it inside its `3d` block only; the copy of that block the
 * style merge puts on every other layer of the style does not make one.
 */
const isBakedGroundLayer = (layer: StyleLayer): boolean =>
  readCarmaConf(layer)?.bakedLighting === true;

/** Which tileset each style group's ground shadows belong to. */
const readGroundShadowOwners = (
  style: StyleSpecification
): Map<unknown, string> => {
  const owners = new Map<unknown, string>();
  for (const layer of style.layers) {
    const tilesetUrl = readBakedTilesetUrl(layer);
    if (tilesetUrl && !owners.has(readStyleGroup(layer)))
      owners.set(readStyleGroup(layer), tilesetUrl);
  }
  return owners;
};

/** The ground shadow layers that come with a tileset's buildings. */
export const findTilesetGroundShadowLayers = (
  style: StyleSpecification,
  tilesetUrl: string
): StyleLayer[] => {
  const owners = readGroundShadowOwners(style);
  return style.layers.filter(
    (layer) =>
      isBakedGroundLayer(layer) &&
      owners.get(readStyleGroup(layer)) === tilesetUrl
  );
};

/**
 * The style as the map gets it: ground shadows of a tileset that has not
 * shown its buildings yet are drawn at zero opacity.
 */
export const holdTilesetGroundShadows = (
  style: StyleSpecification,
  shownTilesetUrls: ReadonlySet<string>
): StyleSpecification => {
  const owners = readGroundShadowOwners(style);
  const held = [...owners.values()].some((url) => !shownTilesetUrls.has(url));
  if (!held) return style;
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const owner = owners.get(readStyleGroup(layer));
      if (
        owner === undefined ||
        shownTilesetUrls.has(owner) ||
        !isBakedGroundLayer(layer)
      )
        return layer;
      const properties = getMapLibreLayerOpacityProperties(layer.type);
      if (properties.length === 0) return layer;
      const paint = (layer as { paint?: Record<string, unknown> }).paint;
      return {
        ...layer,
        paint: {
          ...paint,
          ...Object.fromEntries(properties.map((name) => [name, 0])),
        },
      } as StyleLayer;
    }),
  };
};

/**
 * Give a tileset's ground shadows the opacity the composed style asks for.
 * `composedStyle` is the style before `holdTilesetGroundShadows`.
 */
export const releaseTilesetGroundShadows = (
  map: Pick<MaplibreMap, "getLayer" | "setPaintProperty">,
  composedStyle: StyleSpecification,
  tilesetUrl: string
): void => {
  for (const layer of findTilesetGroundShadowLayers(
    composedStyle,
    tilesetUrl
  )) {
    if (!map.getLayer(layer.id)) continue;
    const paint = (layer as { paint?: Record<string, unknown> }).paint;
    for (const name of getMapLibreLayerOpacityProperties(layer.type)) {
      // absent in the style means MapLibre's default, which undefined restores
      map.setPaintProperty(layer.id, name, paint?.[name]);
    }
  }
};

/**
 * Time after the first drawn buildings at which the ground shadows come even
 * if loading never settles, e.g. while the camera keeps moving.
 */
export const GROUND_SHADOW_RELEASE_FALLBACK_MS = 4000;

/**
 * How long loading has to stay settled. Entering 3D, the camera tilts while
 * the first top-down tiles finish, and the queue runs empty for a moment
 * before the tilted view asks for the rest.
 */
export const GROUND_SHADOW_RELEASE_QUIET_MS = 300;

/**
 * Call `onShown` once the tileset has drawn buildings in the view and has
 * stayed settled (nothing to load, camera at rest) for `quietMs`, or
 * `fallbackMs` after the first drawn buildings. `subscribe` hands `check` to
 * whatever signals a new frame. Returns the stop.
 */
export const watchTilesetBuildingsShown = ({
  isDrawn,
  isSettled,
  subscribe,
  onShown,
  fallbackMs = GROUND_SHADOW_RELEASE_FALLBACK_MS,
  quietMs = GROUND_SHADOW_RELEASE_QUIET_MS,
}: {
  isDrawn: () => boolean;
  isSettled: () => boolean;
  subscribe: (check: () => void) => () => void;
  onShown: () => void;
  fallbackMs?: number;
  quietMs?: number;
}): (() => void) => {
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => void) | undefined;
  const clearQuiet = () => {
    if (quiet !== undefined) clearTimeout(quiet);
    quiet = undefined;
  };
  const stop = () => {
    done = true;
    unsubscribe?.();
    if (timer !== undefined) clearTimeout(timer);
    clearQuiet();
  };
  const finish = () => {
    if (done) return;
    stop();
    onShown();
  };
  const check = () => {
    if (done) return;
    if (!isDrawn()) {
      clearQuiet();
      return;
    }
    timer ??= setTimeout(finish, fallbackMs);
    if (!isSettled()) {
      clearQuiet();
      return;
    }
    // no frame may come while settled, so the timer asks again itself
    quiet ??= setTimeout(() => {
      quiet = undefined;
      if (isDrawn() && isSettled()) finish();
    }, quietMs);
  };
  unsubscribe = subscribe(check);
  // subscribe may already have run check to completion
  if (done) unsubscribe();
  else check();
  return stop;
};
