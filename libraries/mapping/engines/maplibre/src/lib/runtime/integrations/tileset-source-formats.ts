/**
 * Tileset sources that are not 3D Tiles, read through a 3d-tiles-renderer
 * plugin that presents them as a tileset.
 *
 * A style's `3d` block names the format next to its `tilesetUrl`. The engine
 * knows no reader itself: a host registers one per format (the I3S reader
 * lives in cage and comes in through the addons bridge), and a tileset whose
 * format has no reader is not mounted at all rather than fetched as JSON it
 * is not.
 */

/** Formats a style may name; `3dtiles`, or no format at all, is the native one. */
export type TilesetSourceFormat = "3dtiles" | "i3s";

/** What the runtime hands a reader when it builds the renderer. */
export type TilesetSourcePluginContext = {
  /** The style's `tilesetUrl`, which is the renderer's root URL. */
  url: string;
  /** Decodes a Draco buffer on the runtime's own decoder workers. */
  decodeDraco: (buffer: ArrayBuffer) => Promise<{
    position: Float32Array;
    uv?: Float32Array;
    index?: Uint16Array | Uint32Array;
  }>;
  /** The runtime's fetch path (timeouts, wire-size accounting). */
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** Metres added to every height, from the style. */
  heightOffset?: number;
  /**
   * The runtime's glTF loader reads KTX2 textures (`KHR_texture_basisu`). A
   * reader whose source offers them next to JPEG or PNG should prefer them:
   * they stay compressed on the GPU.
   */
  ktx2Textures: boolean;
};

/** Structurally a 3d-tiles-renderer plugin; registered before all others. */
export type TilesetSourcePlugin = {
  name: string;
  priority?: number;
  fetchData?: (
    url: string | URL,
    options?: RequestInit
  ) => Promise<Response> | null;
  dispose?: () => void;
};

export type TilesetSourcePluginFactory = (
  context: TilesetSourcePluginContext
) => TilesetSourcePlugin;

const readers = new Map<TilesetSourceFormat, TilesetSourcePluginFactory>();

/** Makes a format readable. A second registration replaces the first. */
export const registerTilesetSourceFormat = (
  format: Exclude<TilesetSourceFormat, "3dtiles">,
  factory: TilesetSourcePluginFactory
): void => {
  readers.set(format, factory);
};

export const getTilesetSourceReader = (
  format: TilesetSourceFormat | undefined
): TilesetSourcePluginFactory | undefined =>
  format && format !== "3dtiles" ? readers.get(format) : undefined;

/** Whether a tileset of this format can be mounted in this build. */
export const isTilesetSourceFormatReadable = (
  format: TilesetSourceFormat | undefined
): boolean =>
  !format || format === "3dtiles" || readers.has(format);
