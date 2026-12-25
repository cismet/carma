import type { CarmaTwinBoot } from "@carma-twin/types";

/**
 * What a city shows before its app has loaded: the nationwide map around its
 * centre. The app starts with the same view.
 */
export const galleryBoot = (city: string, center: [lng: number, lat: number]) =>
  ({
    // also the name of its storage, so the cities stay apart on one address
    id: `carmaTwin.${city}`,
    firstVisitMap: {
      style:
        "https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/styles/bm_web_col.json",
      defaultView: { center, zoom: 12.5 },
    },
  } satisfies CarmaTwinBoot);

export type GalleryBoot = ReturnType<typeof galleryBoot>;
