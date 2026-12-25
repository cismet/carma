/**
 * Writes the address search data of each city from its official open address
 * register, in the shape the gazetteer reads (web mercator):
 *
 *     node apps/carma-twin-gallery/importer/addresses.ts [<city> …]
 *
 * Downloads are kept; delete `node_modules/.cache/carma-twin/addresses` for a
 * fresh copy.
 */
import { spawn } from "node:child_process";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

import { writeWithChecksum } from "./files.ts";
// eslint-disable-next-line carma/no-direct-proj4 -- node script, the path aliases of the libraries do not resolve here
import proj4 from "proj4";

type Address = {
  street: string;
  number: string;
  suffix: string;
  /** set where a street of this name exists in another town of the register too */
  town?: string;
  /** EPSG:25832 */
  east: number;
  north: number;
};

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "../public/twins");
const CACHE = join(here, "../../../node_modules/.cache/carma-twin/addresses");

const toWebMercator = proj4(
  "+proj=utm +zone=32 +ellps=GRS80 +units=m",
  "EPSG:3857"
);

const download = async (url: string, name: string): Promise<string> => {
  const file = join(CACHE, name);
  if (!existsSync(file)) {
    await mkdir(CACHE, { recursive: true });
    const response = await fetch(url);
    if (!response.ok || !response.body) {
      throw new Error(`${url}: ${response.status}`);
    }
    await pipeline(
      Readable.fromWeb(response.body as never),
      createWriteStream(`${file}.part`)
    );
    await rename(`${file}.part`, file);
  }
  return file;
};

/** "a bahnhof" becomes "a Bahnhof", "haus 3" stands apart from the number */
const readableSuffix = (suffix: string): string => {
  const text = suffix.replace(
    /\b(haus|bahnhof|schiff|turm|baracke)\b/g,
    (word) => word[0].toUpperCase() + word.slice(1)
  );
  return /^\p{L}{2,}/u.test(text) ? ` ${text}` : text;
};

const unescaped = (text: string): string =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

/** the services cut off at this many addresses without saying so */
const PAGE_SIZE = 10000;

/** deegree's gazetteer service ("Dienst für Ortsangaben"), one tag per line */
const fromGazetteerService = async (
  url: string,
  name: string
): Promise<Address[]> => {
  const query = `${url}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=dog:Hauskoordinaten`;
  const hits = await (await fetch(`${query}&RESULTTYPE=hits`)).text();
  const total = Number(/numberMatched="(\d+)"/.exec(hits)?.[1]);
  if (!total) {
    throw new Error(`${url} does not say how many addresses it has`);
  }
  const byId = new Map<string, Address>();
  const pages = Array.from(
    { length: Math.ceil(total / PAGE_SIZE) },
    (_, page) => page
  );
  const readPages = async () => {
    for (let page = pages.shift(); page !== undefined; page = pages.shift()) {
      const file = await download(
        `${query}&COUNT=${PAGE_SIZE}&STARTINDEX=${page * PAGE_SIZE}` +
          "&PROPERTYNAME=dog:strassenname,dog:hausnummer,dog:hausnummernzusatz,iso19112:position",
        `${name}-${page}.gml`
      );
      await readGazetteerPage(file, byId);
    }
  };
  // three requests at a time are enough for one server
  await Promise.all([readPages(), readPages(), readPages()]);
  if (byId.size !== total) {
    console.warn(`${name}: ${byId.size} of ${total} addresses are usable`);
  }
  return [...byId.values()];
};

const readGazetteerPage = async (file: string, byId: Map<string, Address>) => {
  let id = "";
  let current: Partial<Address> = {};
  for await (const line of createInterface({ input: createReadStream(file) })) {
    const match =
      /<(gml:pos|dog:strassenname|dog:hausnummer|dog:hausnummernzusatz)>([^<]*)</.exec(
        line
      );
    if (match) {
      const value = unescaped(match[2]);
      if (match[1] === "gml:pos") {
        [current.east, current.north] = value.split(" ").map(Number);
      } else if (match[1] === "dog:strassenname") {
        current.street = value;
      } else if (match[1] === "dog:hausnummer") {
        current.number = value;
      } else {
        current.suffix = value;
      }
    } else if (line.includes("<dog:Hauskoordinaten ")) {
      id = /gml:id="([^"]+)"/.exec(line)?.[1] ?? "";
    } else if (/geographicIdentifier/.test(line)) {
      // "Hauptstraße 1, 27576 Bremerhaven(OT …)": the register of Bremen
      // covers both towns of the state
      if (/, \d{5} Bremerhaven/.test(line)) {
        current.town = "Bremerhaven";
      }
    } else if (line.includes("</wfs:member>")) {
      if (id && current.street && current.east && current.north) {
        byId.set(id, { number: "", suffix: "", ...current } as Address);
      }
      current = {};
      id = "";
    }
  }
};

const fromFreiburg = async (): Promise<Address[]> => {
  const file = await download(
    "https://geoportal.freiburg.de/wfs/gdm_address/gdm_address_gaz?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature" +
      "&TYPENAMES=ms:addresses&SRSNAME=EPSG:25832&OUTPUTFORMAT=application/json;%20subtype=geojson;%20charset=utf-8",
    "freiburg.geojson"
  );
  const chunks: string[] = [];
  for await (const chunk of createReadStream(file, "utf8")) {
    chunks.push(chunk as string);
  }
  const { features } = JSON.parse(chunks.join("")) as {
    features: {
      properties: Record<string, string>;
      geometry: { coordinates: [number, number] };
    }[];
  };
  return features.map(({ properties, geometry }) => ({
    street: properties.strassenname,
    number: properties.hausnummer,
    suffix: properties.hausnummernzusatz ?? "",
    east: geometry.coordinates[0],
    north: geometry.coordinates[1],
  }));
};

/** Geobasis NRW publishes every address of the state in one file */
const fromNorthRhineWestphalia = async (
  municipality: string
): Promise<Address[]> => {
  const file = await download(
    "https://www.opengeodata.nrw.de/produkte/geobasis/lk/akt/gebref_txt/gebref_EPSG25832_ASCII.zip",
    "gebref.zip"
  );
  const unzip = spawn("unzip", ["-p", file, "gebref.txt"]);
  const addresses: Address[] = [];
  for await (const line of createInterface({ input: unzip.stdout })) {
    const column = line.split(";");
    if (column[10] === municipality) {
      addresses.push({
        street: column[14],
        number: column[15],
        suffix: column[16],
        east: Number(column[18]),
        north: Number(column[19]),
      });
    }
  }
  return addresses;
};

const cities: Record<string, () => Promise<Address[]>> = {
  hamburg: () =>
    fromGazetteerService("https://geodienste.hamburg.de/HH_WFS_DOG", "hamburg"),
  bremen: () =>
    fromGazetteerService("https://geodienste.bremen.de/wfs_dog", "bremen"),
  freiburg: fromFreiburg,
  solingen: () => fromNorthRhineWestphalia("Solingen"),
  remscheid: () => fromNorthRhineWestphalia("Remscheid"),
};

const german = new Intl.Collator("de", { numeric: true });

const point = ({ east, north }: Address) => {
  const [x, y] = toWebMercator.forward([east, north]);
  return { x: Math.round(x), y: Math.round(y) };
};

/** a street is found at the address closest to the middle of all of its own */
const middleOf = (addresses: Address[]): Address => {
  const mean = (key: "east" | "north") =>
    addresses.reduce((sum, address) => sum + address[key], 0) /
    addresses.length;
  const [east, north] = [mean("east"), mean("north")];
  const distance = (a: Address) => Math.hypot(a.east - east, a.north - north);
  return addresses.reduce((best, address) =>
    distance(address) < distance(best) ? address : best
  );
};

const write = async (city: string) => {
  const addresses = await cities[city]();
  const streets = Map.groupBy(addresses, ({ street, town }) =>
    town ? `${street} (${town})` : street
  );
  // one entry per street that carries its house numbers, see
  // `libraries/mapping/fuzzy-search/src/lib/utils/houseNumbers.ts`
  const items = [...streets]
    .sort(([a], [b]) => german.compare(a, b))
    .map(([street, own]) => ({
      s: street,
      nr: 0,
      z: "",
      g: "road",
      ...point(middleOf(own)),
      m: { zl: 17 },
      h: own
        .filter(({ number }) => number)
        .map((address): [string, number, number] => {
          const { x, y } = point(address);
          return [`${address.number}${readableSuffix(address.suffix)}`, x, y];
        })
        .sort(([a], [b]) => german.compare(a, b)),
    }));
  const data = join(OUT, city, "data");
  await mkdir(data, { recursive: true });
  const text = JSON.stringify(items);
  await writeWithChecksum(join(data, "adressen.json"), text);
  console.log(
    `${city}: ${streets.size} streets, ${addresses.length} addresses, ${(
      text.length / 1e6
    ).toFixed(1)} MB`
  );
};

const wanted = process.argv.slice(2);
await Promise.all(
  (wanted.length > 0 ? wanted : Object.keys(cities)).map(write)
);
