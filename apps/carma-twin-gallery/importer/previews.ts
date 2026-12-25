// `compose` runs in the page of a browser
/// <reference lib="dom" />
/**
 * Draws the preview pictures of the catalog cards: every layer once over the
 * grey base map of basemap.de, at the first scale at which it shows something
 * around the town hall. If there is only little, the picture moves there.
 *
 *     node apps/carma-twin-gallery/importer/previews.ts [<portal id> …] [--fresh]
 *
 * Runs after the import. Pictures already there are kept, so a second run only
 * asks for what is missing.
 */
import { createRequire } from "node:module";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseCapabilities } from "./capabilities.ts";
import { createHostGate, createHttp } from "./http.ts";
import { portals, type PortalSource } from "./portals.ts";
import { previewName, previewUrl } from "./preview-files.ts";

const { chromium } = createRequire(import.meta.url)(
  "@playwright/test"
) as typeof import("@playwright/test");

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../public/twins");
const BASE_MAP =
  "https://sgx.geodatenzentrum.de/wms_basemapde?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=de_basemapde_web_raster_grau&STYLES=";
const WIDTH = 320;
const HEIGHT = 200;
/** from the whole city to a few houses, in zooms of 256px tiles */
const ZOOMS = [12.3, 14.5, 16.5, 18.5];
/** the city with its surroundings, for layers that have nothing in the middle */
const WIDE_ZOOM = 10.8;
/** how much closer the picture goes to the little there is */
const CLOSER = 2.2;
/** share of the picture a layer has to draw on to count as shown */
const ENOUGH = 0.004;
const TIMEOUT_MS = 90_000;
const PER_HOST = 4;
const EARTH_RADIUS = 6378137;

type Item = {
  id: string;
  name: string;
  minZoom: number;
  maxZoom: number;
  props: { url: string };
  thumbnail?: string;
};
type Section = { layers: Item[] };

const gate = createHostGate(PER_HOST);

const image = async (url: string): Promise<string | undefined> => {
  try {
    return await gate(new URL(url).host, async () => {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const type = response.headers.get("content-type") ?? "";
      const bytes = Buffer.from(await response.arrayBuffer());
      return response.ok && type.startsWith("image/")
        ? `data:${type.split(";")[0]};base64,${bytes.toString("base64")}`
        : undefined;
    });
  } catch {
    return undefined;
  }
};

const baseMaps = new Map<string, Promise<string | undefined>>();
const baseMap = (view: string) => {
  const url = `${BASE_MAP}${view}`;
  const known =
    baseMaps.get(view) ?? image(url).then((picture) => picture ?? image(url));
  baseMaps.set(view, known);
  return known;
};

/** web mercator */
type Point = { x: number; y: number };

const townHall = ({ longitude, latitude }: PortalSource["center"]): Point => ({
  x: (longitude * Math.PI * EARTH_RADIUS) / 180,
  y:
    Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360)) * EARTH_RADIUS,
});

const metresPerPixel = (zoom: number) =>
  (2 * Math.PI * EARTH_RADIUS) / 256 / 2 ** zoom;

const viewAt = ({ x, y }: Point, zoom: number): string => {
  const metres = metresPerPixel(zoom);
  const box = [
    x - (WIDTH / 2) * metres,
    y - (HEIGHT / 2) * metres,
    x + (WIDTH / 2) * metres,
    y + (HEIGHT / 2) * metres,
  ].map((value) => value.toFixed(1));
  return `&SRS=EPSG:3857&BBOX=${box}&WIDTH=${WIDTH}&HEIGHT=${HEIGHT}&FORMAT=image/png`;
};

/** the scales to try, within what the layer allows */
const zoomsOf = ({ minZoom, maxZoom }: Item): number[] => {
  const allowed = (zoom: number) =>
    Math.min(Math.max(zoom, minZoom + 0.1), maxZoom - 0.1);
  return [
    ...new Set([
      ...ZOOMS.map(allowed).sort((a, b) => a - b),
      allowed(WIDE_ZOOM),
    ]),
  ];
};

/** the answers the import has got already */
const http = createHttp(
  join(OUT, "../../../../node_modules/.cache/carma-twin")
);

type Extent = {
  middle: Point;
  /** at which all of it fits */
  zoom: number;
  covers: (center: PortalSource["center"]) => boolean;
};

/** what the layer covers according to its service */
const extentOf = async (item: Item): Promise<Extent | undefined> => {
  const { body } = await http(
    `${item.props.url}SERVICE=WMS&REQUEST=GetCapabilities`
  );
  const layers = parseCapabilities(body)?.layers;
  const bounds = layers?.get(item.name.split(",")[0])?.bounds;
  if (!bounds) {
    return undefined;
  }
  const [west, south, east, north] = bounds;
  if (!(east > west && north > south)) {
    return undefined;
  }
  const low = townHall({ longitude: west, latitude: south });
  const high = townHall({ longitude: east, latitude: north });
  const metres = Math.max(
    (high.x - low.x) / WIDTH,
    (high.y - low.y) / HEIGHT,
    metresPerPixel(18)
  );
  return {
    middle: { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2 },
    zoom: Math.log2(metresPerPixel(0) / metres),
    covers: ({ longitude, latitude }) =>
      longitude > west &&
      longitude < east &&
      latitude > south &&
      latitude < north,
  };
};

const [, , ...args] = process.argv;
const wanted = args.filter((argument) => !argument.startsWith("--"));
const fresh = args.includes("--fresh");
const browser = await chromium.launch();

const drawPortal = async (portal: PortalSource) => {
  const started = Date.now();
  const page = await browser.newPage();
  const compose = (layer: string, base: string | undefined, enough: number) =>
    page.evaluate(
      async ([layerSource, baseSource, width, height, enough]): Promise<{
        picture?: string;
        some?: Point;
      }> => {
        const load = async (source: string) => {
          const picture = new Image();
          picture.src = source;
          await picture.decode();
          return picture;
        };
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return {};
        const layerPicture = await load(layerSource);
        context.drawImage(layerPicture, 0, 0, width, height);
        const { data } = context.getImageData(0, 0, width, height);
        const pixels = new Uint32Array(data.buffer);
        let drawn = 0;
        let some = -1;
        for (let index = 0; index < pixels.length; index++) {
          // one color all over is as empty as nothing at all
          if (data[index * 4 + 3] > 8 && pixels[index] !== pixels[0]) {
            drawn++;
            some = index;
          }
        }
        if (drawn / pixels.length < enough) {
          return some < 0
            ? {}
            : { some: { x: some % width, y: Math.floor(some / width) } };
        }
        context.globalCompositeOperation = "destination-over";
        if (baseSource) {
          context.drawImage(await load(baseSource), 0, 0, width, height);
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
        return { picture: canvas.toDataURL("image/webp", 0.72) };
      },
      [layer, base, WIDTH, HEIGHT, enough] as [
        string,
        string | undefined,
        number,
        number,
        number
      ]
    );

  const folder = join(OUT, portal.id, "previews");
  await mkdir(folder, { recursive: true });
  const configFile = join(OUT, portal.id, "data/additionalLayerConfig.json");
  const readSections = async () =>
    JSON.parse(await readFile(configFile, "utf8")) as Section[];
  const items = (await readSections()).flatMap(({ layers }) => layers);
  const pictures = new Map<string, Promise<boolean>>();

  const draw = async (item: Item, file: string): Promise<boolean> => {
    if (!fresh) {
      try {
        await access(file);
        return true;
      } catch {
        // not drawn yet
      }
    }
    const shoot = async (center: Point, zoom: number, enough = ENOUGH) => {
      const view = viewAt(center, zoom);
      const layer = await image(
        `${
          item.props.url
        }SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${encodeURIComponent(
          item.name
        )}&STYLES=${view}&TRANSPARENT=TRUE`
      );
      const nothing: Awaited<ReturnType<typeof compose>> = {};
      return layer
        ? compose(layer, await baseMap(view), enough).catch(() => nothing)
        : nothing;
    };
    const extent = await extentOf(item);
    const views = [portal.center, ...(portal.otherCenters ?? [])]
      .filter((center) => !extent || extent.covers(center))
      .flatMap((center) =>
        zoomsOf(item).map((zoom): [Point, number] => [townHall(center), zoom])
      );
    if (extent && extent.zoom < item.maxZoom) {
      views.push([extent.middle, Math.max(extent.zoom, item.minZoom + 0.1)]);
    }
    for (const [middle, zoom] of views) {
      let { picture, some } = await shoot(middle, zoom);
      if (some) {
        const metres = metresPerPixel(zoom);
        const there = {
          x: middle.x + (some.x - WIDTH / 2) * metres,
          y: middle.y - (some.y - HEIGHT / 2) * metres,
        };
        const closer = Math.min(zoom + CLOSER, item.maxZoom - 0.1);
        ({ picture } = await shoot(there, closer, ENOUGH / 4));
      }
      if (picture) {
        await writeFile(file, Buffer.from(picture.split(",")[1], "base64"));
        return true;
      }
    }
    return false;
  };

  await Promise.all(
    items.map(async (item) => {
      const name = previewName(item.props.url, item.name);
      const drawn = pictures.get(name) ?? draw(item, join(folder, name));
      pictures.set(name, drawn);
      await drawn;
    })
  );
  // an import may have written the catalog anew in the meantime
  const sections = await readSections();
  let shown = 0;
  for (const item of sections.flatMap(({ layers }) => layers)) {
    const name = previewName(item.props.url, item.name);
    if (await pictures.get(name)) {
      item.thumbnail = previewUrl(portal.id, name);
      shown++;
    } else {
      delete item.thumbnail;
    }
  }
  await writeFile(configFile, `${JSON.stringify(sections, null, 1)}\n`);
  await page.close();
  console.log(
    `${portal.id}: ${shown} of ${
      items.length
    } layers with a preview, ${Math.round((Date.now() - started) / 1000)}s`
  );
};

await Promise.all(
  portals
    .filter(({ id }) => wanted.length === 0 || wanted.includes(id))
    .map(drawPortal)
);
await browser.close();
