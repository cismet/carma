/**
 * Turns the public configuration of a Masterportal into the catalog files a
 * carmaTwin loads:
 *
 *     node apps/carma-twin-gallery/importer/import.ts [<portal id> …] [--fresh]
 *
 * Every layer goes in only if the twin can show it: its service has to answer,
 * allow requests from other origins, speak web mercator and still know the
 * layer. What stays out is listed with its reason in `<id>/data/import.json`.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseCapabilities,
  type WmsLayer,
  type WmsService,
} from "./capabilities.ts";
import { writeWithChecksum } from "./files.ts";
import { createHttp, type Http } from "./http.ts";
import {
  plainText,
  readEntries,
  type MpConfig,
  type MpEntry,
  type MpGfiTarget,
  type MpLayer,
} from "./masterportal.ts";
import type { ServicePick } from "./nrw.ts";
import { portals, type PortalSource } from "./portals.ts";
import { previewName, previewUrl } from "./preview-files.ts";
import { isShadedItself } from "./tileset.ts";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "../public/twins");
const CACHE = join(here, "../../../node_modules/.cache/carma-twin");

/** scale denominator of zoom 0 with 256px tiles at the equator, 0.28mm pixels */
const SCALE_AT_ZOOM_0 = 559082264;
const MAX_ZOOM = 24;

const INFO_FORMATS = [
  "application/geo+json",
  "application/json",
  "geojson",
  "application/vnd.ogc.gml",
  "text/xml",
  "application/vnd.esri.wms_raw_xml",
  "text/html",
];

type CatalogItem = {
  id: string;
  title: string;
  props?: Record<string, unknown>;
  [key: string]: unknown;
};
type CatalogEntry = {
  Title: string;
  serviceName: string;
  layers: CatalogItem[];
};
type Dropped = { title: string; path: string; type: string; reason: string };

type Drawable = {
  url: string;
  names: string[];
  service: WmsService;
  layers: WmsLayer[];
  source: MpLayer;
};

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** absolute, https, ready to take parameters */
const serviceUrl = (url: string, base: string): string => {
  const absolute = new URL(url.trim(), base);
  if (absolute.protocol === "http:") {
    absolute.protocol = "https:";
  }
  for (const key of [...absolute.searchParams.keys()]) {
    if (/^(service|request|version)$/i.test(key)) {
      absolute.searchParams.delete(key);
    }
  }
  const text = absolute.toString();
  return /[?&]$/.test(text) ? text : `${text}${text.includes("?") ? "&" : "?"}`;
};

const zoomOf = (scale: number, ground = 1): number =>
  Math.log2((SCALE_AT_ZOOM_0 * ground) / scale);

const rounded = (value: number): number => Math.round(value * 100) / 100;

const zoomRange = (
  { source, layers }: Drawable,
  latitude: number
): { minZoom: number; maxZoom: number } => {
  const ground = Math.cos((latitude * Math.PI) / 180);
  const min = [0];
  const max = [MAX_ZOOM];
  const portalMax = Number(source.maxScale);
  const portalMin = Number(source.minScale);
  if (portalMax > 0) min.push(zoomOf(portalMax, ground));
  if (portalMin > 0) max.push(zoomOf(portalMin, ground));
  // several layers drawn as one show as long as one of them does
  if (layers.every((layer) => layer.maxScale)) {
    min.push(Math.min(...layers.map((l) => zoomOf(l.maxScale as number))));
  }
  if (layers.every((layer) => layer.minScale)) {
    max.push(Math.max(...layers.map((l) => zoomOf(l.minScale as number))));
  }
  const minZoom = rounded(Math.min(Math.max(...min), MAX_ZOOM));
  const maxZoom = rounded(Math.min(...max));
  return maxZoom > minZoom
    ? { minZoom, maxZoom }
    : { minZoom: 0, maxZoom: MAX_ZOOM };
};

const infoAttributes = (gfi: MpLayer["gfiAttributes"]): string | undefined => {
  if (gfi === "ignore") {
    return undefined;
  }
  if (!gfi || typeof gfi === "string") {
    return "all";
  }
  const wanted = Object.entries(gfi)
    // charts and other special targets have no place in a table row
    .filter(
      ([, target]) =>
        typeof target === "string" ||
        !(target as { type?: string }).type ||
        ["string", "date", "boolean", "number", "link"].includes(
          (target as { type: string }).type.toLowerCase()
        )
    )
    .map(([attribute, target]): [string, MpGfiTarget] => [
      attribute,
      typeof target === "string"
        ? target
        : {
            name: target.name,
            ...(target.condition ? { condition: target.condition } : {}),
            ...(target.prefix ? { prefix: target.prefix } : {}),
            ...(target.suffix ? { suffix: target.suffix } : {}),
          },
    ]);
  return wanted.length > 0
    ? JSON.stringify(Object.fromEntries(wanted))
    : undefined;
};

const legendOf = ({ source, layers, url, names }: Drawable, base: string) => {
  const own = [source.legendURL || source.legend || []].flat()[0];
  if (typeof own === "string" && own !== "ignore" && own.trim()) {
    try {
      return new URL(own, base).toString().replace(/^http:/, "https:");
    } catch {
      // not an address
    }
  }
  if (own === "ignore" || source.legend === false) {
    return undefined;
  }
  return (
    layers[0].legendUrl?.replace(/^http:/, "https:") ??
    `${url}SERVICE=WMS&VERSION=1.1.1&REQUEST=GetLegendGraphic&FORMAT=image/png&LAYER=${names[0]}`
  );
};

const known = (
  service: WmsService,
  name: string
): [string, WmsLayer] | undefined => {
  const exact = service.layers.get(name);
  if (exact) {
    return [name, exact];
  }
  // GeoServer answers with and without the workspace
  for (const [other, layer] of service.layers) {
    if (
      other.endsWith(`:${name}`) ||
      (name.includes(":") && other === name.slice(name.indexOf(":") + 1))
    ) {
      return [name, layer];
    }
  }
  return undefined;
};

const createServices = (http: Http) => {
  const services = new Map<string, Promise<WmsService | string>>();

  const speaksWebMercator = async (
    url: string,
    service: WmsService,
    latitude: number
  ): Promise<boolean> => {
    if (service.webMercator) {
      return true;
    }
    const [name] = service.layers.keys();
    const y =
      Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360)) * 6378137;
    const answer = await http(
      `${url}SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${name}&STYLES=&SRS=EPSG:3857&BBOX=900000,${y},901000,${
        y + 1000
      }&WIDTH=64&HEIGHT=64&FORMAT=image/png&TRANSPARENT=TRUE`
    );
    return answer.ok && answer.contentType.startsWith("image/");
  };

  const load = async (
    url: string,
    latitude: number
  ): Promise<WmsService | string> => {
    const answer = await http(`${url}SERVICE=WMS&REQUEST=GetCapabilities`);
    if (!answer.ok) {
      return `Dienst antwortet nicht (${answer.error ?? answer.status})`;
    }
    const service = parseCapabilities(answer.body);
    if (!service) {
      return "Dienst liefert keine WMS-Beschreibung";
    }
    if (!answer.cors) {
      return "Dienst erlaubt keinen Zugriff von anderen Seiten (CORS)";
    }
    if (!(await speaksWebMercator(url, service, latitude))) {
      return "Dienst kann kein Web Mercator (EPSG:3857)";
    }
    return service;
  };

  return (url: string, latitude: number) => {
    const service = services.get(url) ?? load(url, latitude);
    services.set(url, service);
    return service;
  };
};

const drawableOf = async (
  member: MpLayer,
  portal: PortalSource,
  serviceAt: ReturnType<typeof createServices>
): Promise<Drawable | string> => {
  if ((member.typ ?? "").toUpperCase() !== "WMS") {
    return `Ebenentyp ${member.typ ?? "unbekannt"}`;
  }
  if (member.isSecured) {
    return "Anmeldung nötig";
  }
  if (!member.url) {
    return "keine Dienstadresse";
  }
  const url = serviceUrl(member.url, portal.portalUrl);
  const service = await serviceAt(url, portal.center.latitude);
  if (typeof service === "string") {
    return service;
  }
  const names = [member.layers ?? []]
    .flat()
    .join(",")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const found = names.flatMap((name) => {
    const layer = known(service, name);
    return layer ? [layer] : [];
  });
  if (found.length === 0) {
    return names.length === 0
      ? "Konfiguration nennt keine Ebene"
      : "Dienst kennt die Ebene nicht mehr";
  }
  return {
    url,
    ...withoutRepeats(
      found.map(([name]) => name),
      found.map(([, layer]) => layer)
    ),
    service,
    source: member,
  };
};

/** a portal may list a layer twice, the service would draw it twice */
const withoutRepeats = (names: string[], layers: WmsLayer[]) => {
  const first = names.map((name, index) => names.indexOf(name) === index);
  return {
    names: names.filter((_, index) => first[index]),
    layers: layers.filter((_, index) => first[index]),
  };
};

/** members of one service become one layer, as in the portal */
const joined = (drawables: Drawable[]): Drawable[] => {
  const byUrl = new Map<string, Drawable>();
  drawables.forEach((drawable) => {
    const same = byUrl.get(drawable.url);
    byUrl.set(
      drawable.url,
      same
        ? {
            ...same,
            ...withoutRepeats(
              [...same.names, ...drawable.names],
              [...same.layers, ...drawable.layers]
            ),
          }
        : drawable
    );
  });
  return [...byUrl.values()];
};

const metadataLinks = (layer: MpLayer) => {
  const seen = new Set<string>();
  return (layer.datasets ?? []).flatMap(({ md_id, show_doc_url }) => {
    if (!md_id || !show_doc_url || seen.has(md_id)) {
      return [];
    }
    seen.add(md_id);
    return [{ url: `${show_doc_url}${md_id}`, text: "Metadaten" }];
  });
};

/** address of one record as the info dialog of the twin reads it */
const recordUrl = (catalog: string, id: string, base: string): string => {
  const url = new URL(catalog.trim(), base);
  url.protocol = "https:";
  url.search = "";
  return (
    `${url.toString()}?service=CSW&version=2.0.2&request=GetRecordById` +
    `&elementsetname=full&outputSchema=http://www.isotc211.org/2005/gmd&id=${id}`
  );
};

/** where a page about a record stands, the catalog service is not far */
const catalogOfPage = (page = ""): string | undefined =>
  /^https?:\/\/metaver\.de\//.test(page)
    ? "https://metaver.de/csw"
    : /^https?:\/\/.+\/geonetwork\/srv\/ger\/(?=catalog\.search)/
        .exec(page)?.[0]
        .concat("csw");

/**
 * The first record that answers a foreign page and has a description. The
 * portal names it for the data set, the map service for the layer.
 */
const createMetadata =
  (http: Http) =>
  async (
    { source, layers }: Drawable,
    { portalUrl: base, metadataCatalog }: PortalSource
  ): Promise<string | undefined> => {
    const candidates = (source.datasets ?? []).flatMap((dataset) => {
      const catalog =
        dataset.csw_url ??
        catalogOfPage(dataset.show_doc_url) ??
        metadataCatalog;
      return dataset.md_id && catalog
        ? [recordUrl(catalog, dataset.md_id, base)]
        : [];
    });
    layers.forEach(({ metadataUrl }) => {
      if (!metadataUrl) {
        return;
      }
      const catalog = catalogOfPage(metadataUrl);
      const id = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.exec(
        metadataUrl
      )?.[0];
      candidates.push(
        catalog && id
          ? recordUrl(catalog, id, base)
          : metadataUrl.replace(/^http:/, "https:")
      );
    });
    for (const url of new Set(candidates)) {
      const { ok, cors, body } = await http(url);
      if (
        ok &&
        cors &&
        /<gmd:abstract[^>/]*>\s*(<gco:CharacterString>)?\s*[^<\s]/.test(body)
      ) {
        return url;
      }
    }
    return undefined;
  };

/** sentences that say nothing about the map */
const withoutBoilerplate = (text: string): string =>
  text
    .replace(/Weitere Daten des Dienstes, die nicht standard-?konform.*$/s, "")
    .replace(
      /Zur genaueren Beschreibung der Daten und (der )?Datenverantwortung nutzen Sie bitte den Verweis zur Datensatzbeschreibung\.?/g,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();

const toItem = (
  entry: MpEntry,
  drawable: Drawable,
  title: string,
  id: string,
  portal: PortalSource,
  serviceName: string
): CatalogItem => {
  const { source, url, names, service, layers } = drawable;
  const attributes = infoAttributes(source.gfiAttributes);
  const infoFormat =
    INFO_FORMATS.find(
      (format) =>
        format === source.infoFormat && service.infoFormats.includes(format)
    ) ?? INFO_FORMATS.find((format) => service.infoFormats.includes(format));
  const queryable =
    attributes !== undefined &&
    infoFormat !== undefined &&
    layers.some((layer) => layer.queryable);
  const legend = legendOf(drawable, portal.portalUrl);
  const dataset = source.datasets?.[0];
  const abstract =
    [layers[0].abstract, service.abstract]
      .map((text) => withoutBoilerplate(plainText(text)))
      // some services repeat the technical name of the layer here
      .find((text) => /\s/.test(text) && text !== title) ?? "";
  const attribution = plainText(source.layerAttribution);
  const organization = plainText(service.organization);
  const description = [
    abstract,
    attribution && attribution !== "nicht vorhanden"
      ? attribution
      : organization && `Quelle: ${organization}`,
  ]
    .filter(Boolean)
    .join(" ");
  const deeper = entry.path.slice(portal.folderLevels);
  const tags = [
    ...new Set(
      [...deeper, plainText(dataset?.md_name), dataset?.kategorie_organisation]
        .filter((tag): tag is string => Boolean(tag))
        .filter((tag) => tag !== title)
    ),
  ];
  const preview = previewName(url, names.join(","));
  return {
    id,
    title,
    description,
    // drawn by previews.ts
    ...(existsSync(join(OUT, portal.id, "previews", preview))
      ? { thumbnail: previewUrl(portal.id, preview) }
      : {}),
    name: names.join(","),
    type: "layer",
    layerType: source.singleTile ? "wmts-nt" : "wmts",
    url,
    tags,
    keywords: queryable
      ? [
          `carmaConf://infoAttributes:${attributes}`,
          `carmaConf://infoFormat:${infoFormat}`,
        ]
      : [],
    queryable,
    ...zoomRange(drawable, portal.center.latitude),
    serviceName,
    props: {
      url,
      Name: names.join(","),
      Style: legend
        ? [{ LegendURL: [{ Format: "image/png", OnlineResource: legend }] }]
        : [],
    },
    links: metadataLinks(source),
  };
};

const OTHER_TOPICS = "Weitere Themen";

const sectionOf = (path: string[], levels: number): string =>
  path
    .slice(0, levels)
    // some portals nest a folder in one of the same name
    .filter((name, index, names) => name && name !== names[index - 1])
    .join(": ") || OTHER_TOPICS;

const wordsOf = (text: string) => text.toLowerCase().match(/\p{L}{4,}/gu) ?? [];

/**
 * In the portal a layer stands below the name of its data set, on its card in
 * the catalog it stands alone. "Jahrgang 1950-1960" gets the name of the data
 * set behind it, unless it has a word of it already or is long enough to speak
 * for itself.
 */
const SHORT_TITLE = 32;
const speaking = (title: string, dataset: string | undefined): string => {
  if (!dataset || dataset === title || title.length > SHORT_TITLE) {
    return title;
  }
  const own = wordsOf(title);
  const shared = wordsOf(dataset).some((word) =>
    own.some((other) => other.includes(word) || word.includes(other))
  );
  return shared ? title : `${title} (${dataset})`;
};

/**
 * Where a section has several layers of one title, the folder that told them
 * apart in the portal goes behind it.
 */
const toldApart = (
  items: { item: CatalogItem; folders: string[] }[]
): CatalogItem[] => {
  const byTitle = new Map<string, typeof items>();
  items.forEach((entry) =>
    byTitle.set(entry.item.title, [
      ...(byTitle.get(entry.item.title) ?? []),
      entry,
    ])
  );
  return items.map(({ item, folders }) => {
    const twins = byTitle.get(item.title) ?? [];
    if (twins.length === 1 || folders.length === 0) {
      return item;
    }
    const deepest = twins.map((twin) => twin.folders.at(-1));
    const hint =
      new Set(deepest).size === twins.length
        ? folders.at(-1)
        : folders.join(", ");
    return hint === item.title
      ? item
      : { ...item, title: `${item.title} (${hint})` };
  });
};

/** a tileset as a style the 3D view mounts, see `Tiles3dConfig` */
const tilesetItem = async (
  entry: MpEntry,
  layer: MpLayer,
  portal: PortalSource,
  serviceName: string,
  shadedItself: (tilesetUrl: string) => Promise<boolean>
): Promise<{ item: CatalogItem; file: string; style: object }> => {
  const url = new URL(layer.url as string, portal.portalUrl).toString();
  const tilesetUrl = url.endsWith(".json")
    ? url
    : `${url.replace(/\/$/, "")}/tileset.json`;
  const folder = tilesetUrl.split("/").at(-2) ?? "";
  const title = portal.tilesetTitles?.[folder] ?? entry.title;
  const name = slug(`${title}-${layer.id}`);
  const file = `3d/${name}.style.json`;
  const attribution = plainText(layer.layerAttribution);
  const description =
    attribution && attribution !== "nicht vorhanden" ? attribution : "";
  return {
    file,
    style: {
      version: 8,
      metadata: {
        carmaConf: {
          layerInfo: {
            title,
            description,
            tags: ["3D"],
            keywords: ["carmaconf://blockLegacyGetFeatureInfo"],
          },
          "3d": {
            renderMode: "tiles3d",
            tilesetUrl,
            // a mesh brings the ground along, everything else stands on it
            ...(/mesh/i.test(`${title} ${tilesetUrl}`)
              ? { providesTerrain: true }
              : { terrainMandatory: true }),
            ...((await shadedItself(tilesetUrl)) ? {} : { faceShading: {} }),
          },
        },
      },
      // draws nothing: MapLibre credits the sources its visible layers use,
      // and a tileset is none of them. A symbol layer, because every other kind
      // is switched off below a mesh.
      sources: {
        [name]: {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
          ...(portal.tilesetCredit
            ? { attribution: portal.tilesetCredit }
            : {}),
        },
      },
      layers: [{ id: name, type: "symbol", source: name }],
    },
    item: {
      id: `${serviceName}:${layer.id}`,
      title,
      description,
      type: "object",
      layerType: "vector",
      tags: ["3D"],
      keywords: [],
      serviceName,
      vectorStyle: `../twins/${portal.id}/data/${file}`,
    },
  };
};

/** what a pick names, in the form of a portal's own entries */
const regionalEntries = async (
  picks: ServicePick[],
  portal: PortalSource,
  serviceAt: ReturnType<typeof createServices>
): Promise<MpEntry[]> =>
  (
    await Promise.all(
      picks.map(async ({ topic, url, layers = {}, series }) => {
        const wanted = Object.entries(layers);
        if (series) {
          const service = await serviceAt(
            serviceUrl(url, portal.portalUrl),
            portal.center.latitude
          );
          if (typeof service !== "string") {
            [...service.layers.keys()].sort().forEach((name) => {
              const match = series.name.exec(name);
              if (match) {
                wanted.push([name, series.title(match)]);
              }
            });
          }
        }
        return wanted.map(([names, title]): MpEntry => {
          const id = slug(`${url.split("/").at(-1)}-${title}`);
          return {
            id,
            title,
            path: [topic],
            members: [{ id, name: title, typ: "WMS", url, layers: names }],
            missing: [],
          };
        });
      })
    )
  ).flat();

/**
 * A statewide service may have nothing at all in one city. A layer counts as
 * empty when it is blank for the whole city and again close up, where layers
 * with a scale limit start to draw.
 */
const drawsNear = async (
  { url, names }: Drawable,
  { longitude, latitude }: PortalSource["center"],
  http: Http
): Promise<boolean> => {
  const radius = 6378137;
  const x = (longitude * Math.PI * radius) / 180;
  const y =
    Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360)) * radius;
  const views = [
    [10000, 1024],
    [1500, 1024],
    [400, 1024],
  ];
  for (const [reach, size] of views) {
    const box = [x - reach, y - reach, x + reach, y + reach]
      .map(Math.round)
      .join(",");
    const answer = await http(
      `${url}SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${encodeURIComponent(
        names.join(",")
      )}&STYLES=&SRS=EPSG:3857&BBOX=${box}&WIDTH=${size}&HEIGHT=${size}&FORMAT=image/png&TRANSPARENT=TRUE`
    );
    if (
      answer.ok &&
      answer.contentType.startsWith("image/") &&
      answer.blank === false
    ) {
      return true;
    }
  }
  return false;
};

const importPortal = async (portal: PortalSource, http: Http) => {
  const started = Date.now();
  const serviceAt = createServices(http);
  const metadataOf = createMetadata(http);
  const readPublished = async ({
    configUrl,
    servicesUrl,
  }: NonNullable<PortalSource["published"]>) => {
    const [config, services] = await Promise.all(
      [configUrl, servicesUrl].map(async (url) => {
        const answer = await http(url);
        if (!answer.ok) {
          throw new Error(`${url}: ${answer.error ?? answer.status}`);
        }
        return JSON.parse(answer.body.replace(/^\uFEFF/, "")) as unknown;
      })
    );
    return readEntries(config as MpConfig, services as MpLayer[]);
  };
  const { background, subject: own } = portal.published
    ? await readPublished(portal.published)
    : { background: [], subject: [] };
  const regional = await regionalEntries(
    portal.regional ?? [],
    portal,
    serviceAt
  );
  const subject = [...own, ...regional];
  const serviceName = `${portal.id}Layers`;
  const objectService = `${portal.id}Objects`;

  const dropped: Dropped[] = [];
  const sections = new Map<
    string,
    { item: CatalogItem; drawable: Drawable; folders: string[] }[]
  >();
  const ownDrawables = new Set<string>();
  const signature = ({ url, names }: Drawable) => `${url} ${names.join(",")}`;
  const objects: CatalogItem[] = [];
  const styles: { file: string; style: object }[] = [];
  const usedIds = new Set<string>();

  const drop = (entry: MpEntry, member: MpLayer | undefined, reason: string) =>
    dropped.push({
      title: entry.title || entry.id,
      path: entry.path.join(": "),
      type: member?.typ ?? "",
      reason,
    });

  const resolved = await Promise.all(
    subject.map(async (entry) => ({
      entry,
      members: await Promise.all(
        entry.members.map(async (member) => ({
          member,
          drawable:
            member.typ === "TileSet3D"
              ? undefined
              : await drawableOf(member, portal, serviceAt).then(
                  async (drawable) =>
                    typeof drawable === "string" ||
                    !regional.includes(entry) ||
                    (await drawsNear(drawable, portal.center, http))
                      ? drawable
                      : "im Stadtgebiet leer"
                ),
        }))
      ),
    }))
  );

  for (const { entry, members } of resolved) {
    entry.missing.forEach((id) =>
      drop(entry, undefined, `Kennung ${id} fehlt in der Diensteliste`)
    );
    for (const { member, drawable } of members) {
      if (member.typ === "TileSet3D") {
        const tileset = await tilesetItem(
          entry,
          member,
          portal,
          objectService,
          isShadedItself
        );
        const answer = await http(
          (
            tileset.style as {
              metadata: { carmaConf: { "3d": { tilesetUrl: string } } };
            }
          ).metadata.carmaConf["3d"].tilesetUrl
        );
        if (answer.ok && answer.cors) {
          objects.push(tileset.item);
          styles.push(tileset);
        } else {
          drop(
            entry,
            member,
            `Kachelsatz antwortet nicht (${answer.error ?? answer.status})`
          );
        }
      } else if (typeof drawable === "string") {
        drop(entry, member, drawable);
      }
    }
    const drawables = joined(
      members.flatMap(({ drawable }) =>
        drawable && typeof drawable !== "string" ? [drawable] : []
      )
    );
    drawables.forEach((drawable, index) => {
      if (regional.includes(entry) && ownDrawables.has(signature(drawable))) {
        drop(entry, drawable.source, "steht schon in den Themen der Stadt");
        return;
      }
      ownDrawables.add(signature(drawable));
      const several = drawables.length > 1;
      const title = several
        ? `${entry.title} (${
            plainText(drawable.source.name) || drawable.names[0]
          })`
        : speaking(
            entry.title,
            entry.path.slice(portal.folderLevels).at(-1) ??
              plainText(drawable.source.datasets?.[0]?.md_name)
          );
      let id = `${serviceName}:${entry.id}${several ? `-${index + 1}` : ""}`;
      // one layer may stand in several folders
      for (let copy = 2; usedIds.has(id); copy++) {
        id = `${id.replace(/~\d+$/, "")}~${copy}`;
      }
      usedIds.add(id);
      const section = sectionOf(entry.path, portal.folderLevels);
      const items = sections.get(section) ?? [];
      items.push({
        item: toItem(entry, drawable, title, id, portal, serviceName),
        drawable,
        folders: entry.path.slice(portal.folderLevels),
      });
      sections.set(section, items);
    });
  }

  let described = 0;
  await Promise.all(
    [...sections.values()].flat().map(async ({ item, drawable }) => {
      const record = await metadataOf(drawable, portal);
      if (record) {
        described++;
        item.props = {
          ...item.props,
          MetadataURL: [{ OnlineResource: record }],
        };
      }
    })
  );

  const ordered = [...sections].sort(
    ([a], [b]) => Number(a === OTHER_TOPICS) - Number(b === OTHER_TOPICS)
  );
  const layerConfig: CatalogEntry[] = ordered.map(([Title, items]) => ({
    Title,
    serviceName: `${serviceName}${slug(Title)}`,
    layers: toldApart(items).map((layer) => ({
      ...layer,
      serviceName: `${serviceName}${slug(Title)}`,
    })),
  }));
  const objectConfig: CatalogEntry[] =
    objects.length > 0
      ? [{ Title: "3D-Daten", serviceName: objectService, layers: objects }]
      : [];

  const backgrounds = await Promise.all(
    background.map(async (entry) => ({
      title: entry.title,
      members: await Promise.all(
        entry.members.map(async (member) => {
          const drawable = await drawableOf(member, portal, serviceAt);
          return typeof drawable === "string"
            ? { id: member.id, typ: member.typ, reason: drawable }
            : {
                id: member.id,
                url: drawable.url,
                layers: drawable.names.join(","),
                attribution: plainText(member.layerAttribution),
                ...zoomRange(drawable, portal.center.latitude),
              };
        })
      ),
    }))
  );

  const reasons: Record<string, number> = {};
  dropped.forEach(({ reason }) => {
    const key = reason.replace(/Kennung \S+/, "Kennung");
    reasons[key] = (reasons[key] ?? 0) + 1;
  });
  const layerCount = layerConfig.reduce(
    (sum, { layers }) => sum + layers.length,
    0
  );
  const report = {
    portal: portal.portalUrl,
    entries: subject.length,
    layers: layerCount,
    queryable: layerConfig.reduce(
      (sum, { layers }) => sum + layers.filter((l) => l.queryable).length,
      0
    ),
    /** layers with a record in a metadata catalog */
    described,
    sections: layerConfig.length,
    objects: objects.length,
    reasons: Object.fromEntries(
      Object.entries(reasons).sort(([, a], [, b]) => b - a)
    ),
    backgrounds,
    dropped,
  };

  const data = join(OUT, portal.id, "data");
  await mkdir(join(data, "3d"), { recursive: true });
  const write = (file: string, content: unknown) =>
    writeFile(join(data, file), `${JSON.stringify(content, null, 1)}\n`);
  await Promise.all([
    write("additionalLayerConfig.json", layerConfig),
    write("additionalSensorConfig.json", []),
    write("additionalObjectConfig.json", objectConfig),
    writeWithChecksum(join(data, "systemMessages.json"), "{}\n"),
    write("import.json", report),
    ...styles.map(({ file, style }) => write(file, style)),
  ]);

  console.log(
    `${portal.id}: ${subject.length} entries, ${layerCount} layers (${
      report.queryable
    } queryable, ${described} with metadata) in ${
      layerConfig.length
    } sections, ${objects.length} tilesets, ${
      dropped.length
    } left out, ${Math.round((Date.now() - started) / 1000)}s`
  );
  Object.entries(report.reasons).forEach(([reason, count]) =>
    console.log(`  ${count} × ${reason}`)
  );
};

const [, , ...args] = process.argv;
const wanted = args.filter((argument) => !argument.startsWith("--"));
const http = createHttp(CACHE, { fresh: args.includes("--fresh") });
const failures = (
  await Promise.allSettled(
    portals
      .filter(({ id }) => wanted.length === 0 || wanted.includes(id))
      .map((portal) => importPortal(portal, http))
  )
).filter((result) => result.status === "rejected");
failures.forEach(({ reason }) => console.error("import failed:", reason));
process.exitCode = failures.length > 0 ? 1 : 0;
