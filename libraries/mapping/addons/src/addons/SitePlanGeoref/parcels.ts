import {
  tryDirectLandParcelMatch,
  type LandParcelDataStructure,
  type Option,
} from "@carma-mapping/fuzzy-search";

/** Gemarkung-Flur-Zähler, with a Nenner after a further dash */
const PARCEL_PATTERN = /(?<!\d)(\d{4})-(\d{3})-(\d{1,5})(?:-(\d{1,4}))?(?!\d)/g;

/**
 * The parcels a site plan's file name lists, in its order and written the way
 * the land parcel search reads them. Without `data` the Gemarkung keeps its key.
 */
export const parcelsOfFileName = (
  fileName: string,
  data: LandParcelDataStructure | undefined
): string[] =>
  Array.from(
    fileName.matchAll(PARCEL_PATTERN),
    ([, gemarkung, flur, zaehler, nenner]) =>
      `${data?.[gemarkung]?.gemarkung ?? gemarkung}-${flur}-${zaehler}` +
      (nenner ? `/${nenner}` : "")
  );

/** the search's own option for a completely written parcel, if there is one */
export const findParcel = (
  text: string,
  data: LandParcelDataStructure | undefined
): Option | undefined =>
  data && tryDirectLandParcelMatch(text, data)?.[0]?.options?.[0];
