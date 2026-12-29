/**
 * The geoportal is the Wuppertal instance of carmaTwin. The entry only names
 * the instance; what happens in which order is in `twin/start.ts`.
 *
 * Nothing else belongs here: every static import of this module is loaded
 * before the first map can show.
 */
import { startCarmaTwin } from "@carma-twin/start";
import { wuppertalBoot } from "./boot";

startCarmaTwin({
  boot: wuppertalBoot,
  loadApp: () => import("./app"),
});
