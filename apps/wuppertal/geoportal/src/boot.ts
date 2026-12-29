import type { CarmaTwinBoot } from "@carma-twin/types";

/** loaded before the app, so nothing heavy may be imported here */
export const wuppertalBoot: CarmaTwinBoot = {
  id: "geoportal",
  /**
   * The light variant of the default base map (the vector Stadtplan without
   * its ALKIS sources, built by the tiling pipeline next to
   * `stadtplan/style.json`, which names it as its `bootStyle`) at the default
   * view. The app map draws the full Stadtplan over it. If the default base
   * map changes and this is not updated, a first visit shows the old one for a
   * moment; from the second visit on the stored hint is used.
   */
  firstVisitMap: {
    style: "https://tiles.cismet.de/stadtplan/boot.style.json",
    defaultView: { center: [7.20028, 51.27174], zoom: 12 },
  },
  // the curating show draws for an audience and must not show anything but its
  // own map
  skipBootMapRoutes: ["/pm-show"],
};
