/**
 * The strips the miniature look is drawn from, free of React, so the
 * geometry can be tested on its own. The look itself (`TiltShiftLook`) and
 * its defaults, bounds and clamping are in `tilt-shift-look.ts`.
 */
import type { TiltShiftLook } from "./tilt-shift-look";

/**
 * One blurred strip of the overlay. `top` and `height` are shares of the
 * map's height; the mask fades the strip in from its edge facing the sharp
 * band, over `fadeShare` of its own height (above 1 when the strip ends
 * before the fade is complete, which CSS gradients accept).
 */
export type TiltShiftStrip = {
  side: "top" | "bottom";
  top: number;
  height: number;
  blurPx: number;
  fadeShare: number;
};

/** how many blur levels each side stacks; more is smoother and costs more */
export const TILT_SHIFT_LEVELS = 4;

/** strips thinner than this are not worth a backdrop pass */
const MIN_STRIP_SHARE = 0.002;

/**
 * The strips that make up the look, drawn in order.
 *
 * A single blurred layer under a gradient mask only cross-fades between sharp
 * and fully blurred, which reads as a haze rather than a lens. So each side
 * stacks `levels` layers: layer i starts i/levels of the way along the ramp,
 * fades in over one step and stays on to the screen edge. A backdrop filter
 * sees the layers below it, so the blurs compound; with the radius doubling
 * from layer to layer and scaled so the compound at the edge equals `blur`,
 * the blur grows smoothly from zero at the band to `blur` at the ramp's end.
 *
 * Each strip covers only its own part of the screen, so the blurred area is
 * no bigger than the look needs.
 */
export const tiltShiftStrips = (
  look: TiltShiftLook,
  levels: number = TILT_SHIFT_LEVELS
): TiltShiftStrip[] => {
  if (look.blur <= 0 || levels < 1) return [];

  const bandTop = look.focus - look.width / 2;
  const bandBottom = look.focus + look.width / 2;
  const step = look.ramp / levels;

  // radius_i = k * 2^(i - levels); k chosen so sqrt(sum radius_i^2) = blur
  const sumOfSquares = Array.from({ length: levels }, (_, i) =>
    Math.pow(4, i + 1 - levels)
  ).reduce((sum, value) => sum + value, 0);
  const scale = look.blur / Math.sqrt(sumOfSquares);

  const strips: TiltShiftStrip[] = [];
  for (let i = 0; i < levels; i++) {
    const blurPx = scale * Math.pow(2, i + 1 - levels);
    const start = i * step;

    const topHeight = bandTop - start;
    if (topHeight > MIN_STRIP_SHARE) {
      strips.push({
        side: "top",
        top: 0,
        height: topHeight,
        blurPx,
        fadeShare: step / topHeight,
      });
    }

    const bottomTop = bandBottom + start;
    const bottomHeight = 1 - bottomTop;
    if (bottomHeight > MIN_STRIP_SHARE) {
      strips.push({
        side: "bottom",
        top: bottomTop,
        height: bottomHeight,
        blurPx,
        fadeShare: step / bottomHeight,
      });
    }
  }
  return strips;
};
