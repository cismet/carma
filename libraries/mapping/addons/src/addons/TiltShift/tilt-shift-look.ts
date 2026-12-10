/**
 * The miniature look's knobs, free of React and the addon registry, so the
 * strip geometry and its tests need nothing else.
 */

/**
 * Where the sharp band sits and how the blur grows away from it. Every
 * length is a share of the map's height, so the look stays the same when the
 * window is resized.
 */
export type TiltShiftLook = {
  /** 0..1: middle of the sharp band, measured from the top of the map */
  focus: number;
  /** 0..1: height of the sharp band */
  width: number;
  /** 0..1: distance from the band's edge over which the blur grows to full */
  ramp: number;
  /** CSS pixels: the blur at the end of the ramp and beyond */
  blur: number;
};

export const TILT_SHIFT_LOOK_DEFAULT: TiltShiftLook = {
  // a tilted camera has the near ground below the middle; the band sits there
  focus: 0.55,
  width: 0.2,
  ramp: 0.3,
  blur: 8,
};

/** the ribbon's slider bounds; a stored or configured look is clamped to them */
export const TILT_SHIFT_LOOK_BOUNDS: Record<
  keyof TiltShiftLook,
  [min: number, max: number]
> = {
  focus: [0.1, 0.9],
  width: [0, 0.8],
  ramp: [0.02, 0.8],
  blur: [0, 24],
};

export const LOOK_KEYS = Object.keys(
  TILT_SHIFT_LOOK_BOUNDS
) as (keyof TiltShiftLook)[];

/**
 * Every knob clamped to its bounds; a knob that is missing or unusable is
 * taken from `base` (a route's configured look, or the built-in default).
 */
export const resolveTiltShiftLook = (
  look?: unknown,
  base: TiltShiftLook = TILT_SHIFT_LOOK_DEFAULT
): TiltShiftLook => {
  const resolved: TiltShiftLook = { ...base };
  if (typeof look !== "object" || look === null) return resolved;
  const record = look as Record<string, unknown>;
  for (const key of LOOK_KEYS) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      const [min, max] = TILT_SHIFT_LOOK_BOUNDS[key];
      resolved[key] = Math.min(max, Math.max(min, value));
    }
  }
  return resolved;
};
