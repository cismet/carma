/**
 * How the rippling water looks and moves (the flood layer's `ripples`
 * experiment): its colour, the sky it mirrors, and what keeps the surface
 * restless. One plain object, so a settings panel can hold it, change any
 * value and hand the whole thing back to the layer.
 */

export type WaterSky = "sky" | "overcast" | "dawn" | "sunset";

export type WaterLook = {
  /** the water's own colour, `#rrggbb` */
  color: string;
  /** 0 to 1: how bright that colour comes out */
  luminosity: number;
  /** 0 to 0.6: spreads the mirrored sun wider and dimmer, as on matte water */
  roughness: number;
  /** 0 to 1: cover where the water mirrors nothing */
  opacity: number;
  /** 0 to 1: share of the sky mirrored when looking straight down */
  mirror: number;
  /** the sky the water mirrors */
  sky: WaterSky;
  /** 0 to 1: how much of that sky is cloud */
  clouds: number;
  /** degrees clockwise from north */
  sunAzimuth: number;
  /** degrees above the horizon */
  sunElevation: number;
  /** how many times steeper the ripples are drawn than simulated */
  rippleGain: number;
  /** 0 to 1: how thick the water is; fine ripples die out first, rings sooner */
  viscosity: number;
  /** weak drops per second all over the water, its restlessness */
  unrest: number;
  /** metres: the strongest of those drops */
  unrestStrength: number;
  /** seconds between bigger drops whose ring can be followed; 0: none */
  ringEvery: number;
  /** rain drops per second on the water; 0: dry */
  rain: number;
};

export const WATER_LOOK_DEFAULT: WaterLook = {
  color: "#0b2a4a",
  luminosity: 0.35,
  roughness: 0.15,
  opacity: 0.8,
  mirror: 0.3,
  sky: "sky",
  clouds: 0.5,
  sunAzimuth: 312,
  sunElevation: 53,
  rippleGain: 8,
  viscosity: 0,
  unrest: 60,
  unrestStrength: 0.02,
  ringEvery: 1.75,
  rain: 0,
};

type Rgb = [number, number, number];

export const WATER_SKIES: Record<
  WaterSky,
  { label: string; zenith: Rgb; horizon: Rgb; clouds: Rgb; sun: Rgb }
> = {
  sky: {
    label: "Himmel",
    zenith: [0.32, 0.5, 0.78],
    horizon: [0.8, 0.86, 0.93],
    clouds: [0.97, 0.97, 0.98],
    sun: [1.0, 0.97, 0.9],
  },
  overcast: {
    label: "Bedeckt",
    zenith: [0.58, 0.61, 0.66],
    horizon: [0.8, 0.82, 0.84],
    clouds: [0.88, 0.89, 0.9],
    sun: [0.5, 0.5, 0.48],
  },
  dawn: {
    label: "Morgen",
    zenith: [0.36, 0.45, 0.66],
    horizon: [0.95, 0.8, 0.72],
    clouds: [0.98, 0.86, 0.82],
    sun: [1.0, 0.85, 0.7],
  },
  sunset: {
    label: "Abend",
    zenith: [0.22, 0.25, 0.45],
    horizon: [1.0, 0.6, 0.36],
    clouds: [0.95, 0.62, 0.5],
    sun: [1.0, 0.65, 0.35],
  },
};
