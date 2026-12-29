import type { LayerMap, NamedLayers } from "@carma-appframeworks/portals";

import type {
  BackgroundConfig,
  Description3d,
  Libre3dOption,
} from "../../app/config/geoportalBackground";
import { MapStyleKeys } from "../../app/constants/MapStyleKeys";
import { germanBaseMaps } from "./base-maps";

/** a map service of the city or its state as a base map */
export type CityBaseMap = {
  /** short name, unique among the city's base maps, letters and digits only */
  id: string;
  title: string;
  source:
    | {
        type: "wms";
        /** address of the service up to and including the question mark */
        url: string;
        layers: string;
      }
    /** ready-made tiles, `{z}`, `{x}` and `{y}` in the url */
    | { type: "tiles"; url: string; maxZoom: number };
  /**
   * from this zoom on the map is readable; further out the map `below` shows
   */
  fromZoom?: number;
  /**
   * id of the base map drawn beneath, "basemapGrau" where `fromZoom` is set.
   * Also for a slow service: the map below shows until its own tiles arrive.
   */
  below?: string;
  /** who publishes the map, shown with the map, e.g. "© Stadt Wuppertal" */
  attribution: string;
  /** "Informationen" of the map switch: what it shows, from whom, which licence */
  inhalt: string;
  /** ... and what it is good for */
  eignung: string;
};

/** what one side of the map switch draws in 3D, the first is the default */
export type CityModels3d = {
  /** label of the switch in 3D */
  title: string;
  options: (Pick<Libre3dOption, "styles" | "coversBase" | "opacity"> & {
    title?: string;
    description3d: Description3d;
  })[];
};

type GermanBaseMapId = keyof typeof germanBaseMaps;

const NATIONWIDE: GermanBaseMapId[] = [
  "basemapFarbe",
  "basemapGrau",
  "basemapRelief",
  "osm",
];

const models = (
  base: string,
  { title, options }: CityModels3d
): {
  title3d: string;
  description3d: Description3d;
  libre3d: Libre3dOption[];
} => ({
  title3d: title,
  description3d: options[0].description3d,
  libre3d: options.map((option) => ({
    ...option,
    // a mesh is the ground itself, nothing is drawn below it
    ...(option.coversBase ? {} : { base }),
  })),
});

/**
 * The map switch of a city: nationwide base maps plus its own maps on one
 * side, its aerial images on the other, with the 3D models of each.
 */
export const cityBackground = ({
  maps = [],
  aerials,
  buildings3d,
  aerial3d,
}: {
  /** the city's own maps, listed after the nationwide city map */
  maps?: CityBaseMap[];
  /** at least one, the first is the default */
  aerials: [CityBaseMap, ...CityBaseMap[]];
  /** the 3D view of the side "Karte" */
  buildings3d: CityModels3d;
  /** the 3D view of the side "Luftbild" */
  aerial3d: CityModels3d;
}): BackgroundConfig => {
  const own = [...maps, ...aerials];
  const layerName = ({ id }: CityBaseMap) => `city_${id}`;
  const belowOf = ({ below, fromZoom }: CityBaseMap) =>
    below ?? (fromZoom === undefined ? undefined : "basemapGrau");
  const [defaultMap, ...otherNationwide] = NATIONWIDE;

  const namedLayers: NamedLayers = Object.fromEntries(
    own.map((map) => [
      layerName(map),
      {
        ...(map.source.type === "wms"
          ? {
              ...map.source,
              tiled: false,
              // where it has nothing, the map below stays visible
              transparent: belowOf(map) !== undefined,
              version: "1.1.1",
            }
          : map.source),
        attribution: map.attribution,
        ...(map.fromZoom !== undefined ? { minZoom: map.fromZoom } : {}),
      },
    ])
  );
  const layersOf = (map: CityBaseMap): string => {
    const id = belowOf(map);
    const city = own.find((other) => other.id === id);
    const below = city
      ? layersOf(city)
      : id && (germanBaseMaps as LayerMap)[id]?.layers;
    return [below, `${layerName(map)}@100`].filter(Boolean).join("|");
  };
  const layerMap: LayerMap = {
    ...germanBaseMaps,
    ...Object.fromEntries(
      own.map((map) => [
        map.id,
        {
          title: map.title,
          layers: layersOf(map),
          description: `${map.title} ${map.attribution}`,
          inhalt: map.inhalt,
          eignung: map.eignung,
        },
      ])
    ),
  };

  return {
    defaultCategory: MapStyleKeys.TOPO,
    layerMap,
    namedLayers,
    categories: [
      {
        id: MapStyleKeys.TOPO,
        title: "Karte",
        entries: [defaultMap, ...maps.map(({ id }) => id), ...otherNationwide],
        ...models("basemapGrau", buildings3d),
      },
      {
        id: MapStyleKeys.AERIAL,
        title: "Luftbild",
        entries: aerials.map(({ id }) => id),
        ...models(aerials[0].id, aerial3d),
      },
    ],
  };
};
