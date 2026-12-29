/** What a city needs to become an instance of carmaTwin. */
export { MapStyleKeys } from "../../app/constants/MapStyleKeys";
export type {
  BackgroundCategory,
  BackgroundConfig,
  Libre3dOption,
} from "../../app/config/geoportalBackground";
export type { CarmaTwin, CarmaTwinBoot, CarmaTwinTerrain } from "../types";
export { setCarmaTwin } from "../registry";
export { germanBaseMaps, germanNamedLayers } from "./base-maps";
export {
  cityBackground,
  type CityBaseMap,
  type CityModels3d,
} from "./city-background";
export {
  defineCityTwin,
  type CityHome,
  type CityTwinInput,
} from "./define-city-twin";
export type { CityHelp } from "./help-menu";
export { germanBuildings3d, nrwMesh3d } from "./models-3d";
export { germanTerrain } from "./terrain";
