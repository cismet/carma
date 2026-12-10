import { useEffect, useState } from "react";
import { md5FetchJSON } from "react-cismap/tools/fetching";

import type { EnvirometricsNoteFeature } from "@carma-appframeworks/envirometrics";
import { PROJ4_CONVERTERS } from "@carma-commons/utils";

/** one entry of sgk_hinweise.json; geometry in EPSG:25832 */
type HinweisEntry = {
  titel: string;
  kategorie: string;
  beschreibung: string;
  geojson: GeoJSON.Polygon | GeoJSON.MultiPolygon;
};

const MD5_CACHE_PREFIX = "HinweisDataForStarkregengefahrenkarteByCismet";

const toWgs84 = (position: GeoJSON.Position) =>
  PROJ4_CONVERTERS.CRS25832.inverse(position as [number, number]) as [
    number,
    number
  ];

const geometryToWgs84 = (
  geometry: HinweisEntry["geojson"]
): EnvirometricsNoteFeature["geometry"] =>
  geometry.type === "Polygon"
    ? {
        type: "Polygon",
        coordinates: geometry.coordinates.map((ring) => ring.map(toWgs84)),
      }
    : {
        type: "MultiPolygon",
        coordinates: geometry.coordinates.map((polygon) =>
          polygon.map((ring) => ring.map(toWgs84))
        ),
      };

/** the notes on the terrain model (Hinweise), loaded once and in WGS84 */
export const useHinweisNotes = (url: string) => {
  const [notes, setNotes] = useState<EnvirometricsNoteFeature[]>([]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const data = (await md5FetchJSON(MD5_CACHE_PREFIX, url)) as
        | HinweisEntry[]
        | undefined;
      if (cancelled || !Array.isArray(data)) return;
      setNotes(
        data
          .filter((entry) => entry.geojson)
          .map((entry) => ({
            geometry: geometryToWgs84(entry.geojson),
            note: {
              titel: entry.titel,
              kategorie: entry.kategorie,
              beschreibung: entry.beschreibung,
            },
          }))
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [url]);
  return notes;
};
