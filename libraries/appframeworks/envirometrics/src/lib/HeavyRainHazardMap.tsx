import { EnvirometricsMap, type EnvirometricsMapProps } from "./EnvirometricsMap";

/** the name the rainhazardmaps import the map by, as in the old package */
export const HeavyRainHazardMap = (props: EnvirometricsMapProps) => (
  <EnvirometricsMap {...props} />
);

export default HeavyRainHazardMap;
