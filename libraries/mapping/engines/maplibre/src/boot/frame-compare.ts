/**
 * Small copies of the map canvas, to tell whether two frames show the same.
 * Coarse on purpose: a label that fades in or a vehicle that moves on is not a
 * different picture, a missing row of buildings is.
 */
const WIDTH = 320;
const HEIGHT = 200;
/** summed difference of the three channels from which a pixel counts as changed */
const PIXEL_THRESHOLD = 48;

export type FrameSample = Uint8ClampedArray;

let context: CanvasRenderingContext2D | null | undefined;

/** null when the source cannot be read, e.g. without a 2D context */
export const sampleFrame = (
  source: CanvasImageSource,
  backgroundColor?: string
): FrameSample | null => {
  if (context === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    context = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!context) return null;
  try {
    context.fillStyle = backgroundColor || "#fff";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.drawImage(source, 0, 0, WIDTH, HEIGHT);
    return context.getImageData(0, 0, WIDTH, HEIGHT).data;
  } catch {
    return null;
  }
};

/** share of pixels that differ, 0 to 1 */
export const frameDifference = (a: FrameSample, b: FrameSample): number => {
  if (a.length !== b.length || a.length === 0) return 1;
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    const difference =
      Math.abs(a[i] - b[i]) +
      Math.abs(a[i + 1] - b[i + 1]) +
      Math.abs(a[i + 2] - b[i + 2]);
    if (difference > PIXEL_THRESHOLD) changed++;
  }
  return changed / (a.length / 4);
};

/** a vehicle on its way changes less than this, a tile that comes in more */
const STEADY = 0.005;

/**
 * Tells whether a map has stopped changing, for maps that never stop drawing
 * because something small moves on them. Fed with samples of its frames, it
 * answers true once they have looked the same for `steadyMs`.
 */
export const createSteadyCheck = (steadyMs: number) => {
  let reference: FrameSample | undefined;
  let since = 0;
  return {
    reset: () => {
      reference = undefined;
    },
    isSteady: (sample: FrameSample, now: number): boolean => {
      if (!reference || frameDifference(reference, sample) > STEADY) {
        reference = sample;
        since = now;
        return false;
      }
      return now - since >= steadyMs;
    },
  };
};
