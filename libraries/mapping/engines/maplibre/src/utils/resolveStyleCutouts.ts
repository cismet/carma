/**
 * A tileset style may declare which side of a polygon its tileset keeps,
 * next to the tileset in `carmaConf["3d"]`:
 *
 * ```json
 * "sources": {
 *   "cutout": { "type": "geojson", "data": "https://…/footprint.geojson" }
 * },
 * "metadata": { "carmaConf": { "3d": {
 *   "renderMode": "tiles3d", "tilesetUrl": "…",
 *   "cutout": { "source": "cutout", "keep": "outside", "overlap": 8 }
 * } } }
 * ```
 *
 * `source` names a GeoJSON source of the same style, so the polygon is part
 * of the style and can be drawn by its layers as well. Instead of `source` a
 * `url` may point at the GeoJSON directly, or at several that count as one
 * area; a relative one is read against the style's url. After the merge the sources are renamed, so the reference is
 * turned into an absolute `url` (what `TilesetCutout` carries) right after
 * the style is fetched. `overlap` (metres, optional) lets the kept side
 * reach that far across the edge, to hide cracks where two meshes meet.
 */

type StyleCutout = {
  source?: unknown;
  url?: unknown;
  keep?: unknown;
  overlap?: unknown;
};

type StyleWithCutouts = {
  sources?: Record<string, { type?: unknown; data?: unknown } | undefined>;
  metadata?: unknown;
  layers?: Array<{ id?: unknown; metadata?: unknown }>;
};

const absoluteUrl = (url: string, styleUrl: string | undefined): string => {
  try {
    // the style url itself may be a path ("/assets/…"), so it is read
    // against the page first
    const base = new URL(styleUrl ?? "", window.location.href).href;
    return new URL(url, base).href;
  } catch {
    return url;
  }
};

const resolveCutout = (
  cutout: StyleCutout,
  style: StyleWithCutouts,
  styleUrl: string | undefined
): {
  url: string | string[];
  keep: "inside" | "outside";
  overlap?: number;
} | null => {
  const keep = cutout.keep;
  if (keep !== "inside" && keep !== "outside") {
    console.warn("[style-cutout] keep must be inside or outside", { cutout });
    return null;
  }
  const overlap =
    typeof cutout.overlap === "number" && cutout.overlap > 0
      ? { overlap: cutout.overlap }
      : {};
  if (typeof cutout.url === "string") {
    return { url: absoluteUrl(cutout.url, styleUrl), keep, ...overlap };
  }
  if (
    Array.isArray(cutout.url) &&
    cutout.url.length > 0 &&
    cutout.url.every((url) => typeof url === "string")
  ) {
    const url = cutout.url.map((one: string) => absoluteUrl(one, styleUrl));
    return { url, keep, ...overlap };
  }
  if (typeof cutout.source === "string") {
    const source = style.sources?.[cutout.source];
    if (source?.type === "geojson" && typeof source.data === "string") {
      return { url: absoluteUrl(source.data, styleUrl), keep, ...overlap };
    }
    console.warn("[style-cutout] source is no GeoJSON source with a data url", {
      source: cutout.source,
      styleUrl,
    });
    return null;
  }
  console.warn("[style-cutout] cutout needs a source or a url", { cutout });
  return null;
};

/** The metadata with its `carmaConf["3d"].cutout` resolved, or as it was. */
const withResolvedCutout = (
  metadata: unknown,
  style: StyleWithCutouts,
  styleUrl: string | undefined
): unknown => {
  const carmaConf = (metadata as { carmaConf?: Record<string, unknown> })
    ?.carmaConf;
  const tileset = carmaConf?.["3d"] as Record<string, unknown> | undefined;
  const cutout = tileset?.["cutout"] as StyleCutout | undefined;
  if (!tileset || !cutout || typeof cutout !== "object") return metadata;
  const resolved = resolveCutout(cutout, style, styleUrl);
  const rest = { ...tileset };
  delete rest["cutout"];
  return {
    ...(metadata as Record<string, unknown>),
    carmaConf: {
      ...carmaConf,
      "3d": resolved ? { ...rest, cutout: resolved } : rest,
    },
  };
};

/**
 * Resolves the cutouts a fetched style declares, at style level and on its
 * layers. Returns a new style object; the input stays untouched.
 */
export const resolveStyleCutouts = <T>(
  style: T,
  styleUrl: string | undefined
): T => {
  const spec = style as StyleWithCutouts;
  if (!spec || typeof spec !== "object") return style;
  return {
    ...spec,
    metadata: withResolvedCutout(spec.metadata, spec, styleUrl),
    layers: spec.layers?.map((layer) => ({
      ...layer,
      metadata: withResolvedCutout(layer.metadata, spec, styleUrl),
    })),
  } as T;
};
