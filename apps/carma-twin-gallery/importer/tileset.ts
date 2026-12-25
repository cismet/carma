/**
 * Whether the models of a tileset carry their own picture of light and shade:
 * photo textures or materials meant to be shown as they are. The first file of
 * the tileset answers for all of them.
 */
type Tile = {
  content?: { uri?: string; url?: string };
  contents?: { uri?: string; url?: string }[];
  children?: Tile[];
};

const TIMEOUT_MS = 30_000;
const GLB_HEADER = 12;
const CHUNK_HEADER = 8;
const B3DM_HEADER = 28;
const I3DM_HEADER = 32;

const get = async (url: string): Promise<ArrayBuffer> => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${url}`);
  }
  return response.arrayBuffer();
};

const firstModel = async (
  base: string,
  tile: Tile
): Promise<string | undefined> => {
  const content = tile.content ?? tile.contents?.[0];
  const uri = content?.uri ?? content?.url;
  if (uri) {
    const url = new URL(uri, base).toString();
    if (!new URL(url).pathname.endsWith(".json")) {
      return url;
    }
    const nested = JSON.parse(new TextDecoder().decode(await get(url)));
    return firstModel(url, nested.root as Tile);
  }
  for (const child of tile.children ?? []) {
    const found = await firstModel(base, child);
    if (found) {
      return found;
    }
  }
  return undefined;
};

const ascii = (view: DataView, at: number) =>
  String.fromCharCode(
    ...[0, 1, 2, 3].map((index) => view.getUint8(at + index))
  );

/**
 * The JSON part of the glTF in a tile, or the address it gives instead. b3dm
 * wraps one model, cmpt several tiles, i3dm a model or its address.
 */
const gltfJson = (
  view: DataView,
  at = 0
): { json: string } | { uri: string } | undefined => {
  const magic = ascii(view, at);
  if (magic === "cmpt") {
    return gltfJson(view, at + 16);
  }
  if (magic === "b3dm" || magic === "i3dm") {
    const tables = [12, 16, 20, 24].reduce(
      (sum, offset) => sum + view.getUint32(at + offset, true),
      0
    );
    if (magic === "b3dm") {
      return gltfJson(view, at + B3DM_HEADER + tables);
    }
    const model = at + I3DM_HEADER + tables;
    const embedded = view.getUint32(at + B3DM_HEADER, true) === 1;
    if (embedded) {
      return gltfJson(view, model);
    }
    const end = at + view.getUint32(at + 8, true);
    const uri = new TextDecoder()
      .decode(new Uint8Array(view.buffer, model, end - model))
      .replace(/[\0 ]+$/, "");
    return { uri };
  }
  if (magic !== "glTF") {
    return undefined;
  }
  const length = view.getUint32(at + GLB_HEADER, true);
  // binary glTF 1 has a header of the same size: length, then format
  const start = at + GLB_HEADER + CHUNK_HEADER;
  return {
    json: new TextDecoder().decode(new Uint8Array(view.buffer, start, length)),
  };
};

export const isShadedItself = async (tilesetUrl: string): Promise<boolean> => {
  const tileset = JSON.parse(new TextDecoder().decode(await get(tilesetUrl)));
  const model = await firstModel(tilesetUrl, tileset.root as Tile);
  if (!model) {
    throw new Error(`no model in ${tilesetUrl}`);
  }
  let found = gltfJson(new DataView(await get(model)));
  if (found && "uri" in found) {
    const shared = await get(new URL(found.uri, model).toString());
    found =
      ascii(new DataView(shared), 0) === "glTF"
        ? gltfJson(new DataView(shared))
        : { json: new TextDecoder().decode(shared) };
  }
  if (!found || !("json" in found)) {
    throw new Error(`no glTF in ${model}`);
  }
  const gltf = JSON.parse(found.json) as {
    images?: object;
    extensionsUsed?: string[];
  };
  return (
    Object.keys(gltf.images ?? {}).length > 0 ||
    (gltf.extensionsUsed ?? []).includes("KHR_materials_unlit")
  );
};
