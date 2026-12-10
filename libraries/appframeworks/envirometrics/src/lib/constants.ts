/** the display and value modes, under the names the envirometrics apps use */
export const starkregenConstants = {
  SHOW_VELOCITY: "SHOW_VELOCITY",
  SHOW_HEIGHTS: "SHOW_HEIGHTS",
  SHOW_TIMESERIES: "SHOW_TIMESERIES",
  SHOW_MAXVALUES: "SHOW_MAXVALUES",
} as const;

export type DisplayMode =
  | typeof starkregenConstants.SHOW_HEIGHTS
  | typeof starkregenConstants.SHOW_VELOCITY;

export type ValueMode =
  | typeof starkregenConstants.SHOW_MAXVALUES
  | typeof starkregenConstants.SHOW_TIMESERIES;

/**
 * The feature info value while a request runs. -1 is "no water here",
 * undefined "nothing asked yet or the request failed".
 */
export const FEATURE_INFO_VALUE_LOADING = -10;

/**
 * From this zoom on the flow animation runs, unless the config's
 * `minAnimationZoom` says otherwise. Leaflet zoom (256 px tiles), as in the
 * configs; MapLibre's zoom is one less.
 */
export const DEFAULT_MIN_ANIMATION_ZOOM_256 = 17;
