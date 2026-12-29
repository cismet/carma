import type { CarmaTwinTerrain } from "../types";

/**
 * The ground of any German city: Mapterhorn publishes the 1 m terrain models
 * of the state survey offices as one set of open tiles. The heights are those
 * of the state's own data (DHHN2016), the datum the cities' 3D models use too.
 */
export const germanTerrain = ({
  id,
  bounds,
}: {
  /** the city, part of the source id in the map style */
  id: string;
  /**
   * west, south, east, north; outside of it the ground is flat at sea level, so
   * leave room for the view towards the horizon
   */
  bounds: CarmaTwinTerrain["bounds"];
}): CarmaTwinTerrain => ({
  id: `mapterhorn-dem-${id}`,
  url: "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp",
  tileSize: 512,
  minzoom: 5,
  maxzoom: 16,
  encoding: "terrarium",
  format: "webp",
  bounds,
  verticalDatum: "DHHN2016",
  elevation: {
    groundSamplingMeters: 1,
    heightStepMeters: 1 / 256,
    accuracyMeters95: null,
  },
  // lists the state models with their licences
  sourceUrl: "https://mapterhorn.com/attribution",
  attribution:
    '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener noreferrer">© Mapterhorn</a>',
  notes:
    "Terrain tiles by Mapterhorn (https://mapterhorn.com/attribution), made from the state's open terrain model.",
});
