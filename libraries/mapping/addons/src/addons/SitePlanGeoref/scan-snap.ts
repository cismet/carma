import type { Point } from "./crop-rect";

/**
 * What is looked at around a spot. Measured on drawn test scans: smaller loses
 * lines thicker than 3 px, larger is pulled off by lines 1 m away at 1:500.
 *
 * shortcut: the middle of a boundary stone drawn as a circle is not found, look
 * for circles as well when the plans in use need it
 */
const WINDOW_PX = 12;
const WINDOW_SIGMA_PX = 6;
/** fainter than this is paper and JPEG noise */
const MIN_STRENGTH = 0.001;
/** as a part of the strongest corner in reach, so that a stain does not win */
const MIN_RELATIVE_STRENGTH = 0.3;
/** 0 for a straight line, 1 for lines that cross at a right angle */
const MIN_CROSSING = 0.15;
/** a corner has to be the strongest spot this far around it */
const PEAK_RADIUS_PX = 3;
const MAX_REFINE_STEPS = 10;
const REFINED_PX = 0.02;
/** more scan than this below the pointer and nobody can tell which line is meant */
const MAX_RADIUS_PX = 50;

type Pixels = Pick<ImageData, "data" | "width" | "height">;

const WEIGHTS = Array.from({ length: 2 * WINDOW_PX + 1 }, (_, i) =>
  Math.exp(-((i - WINDOW_PX) ** 2) / (2 * WINDOW_SIGMA_PX ** 2))
);
const WEIGHT_SUM = WEIGHTS.reduce((sum, weight) => sum + weight, 0);

/** the brightness slope at every pixel, 0 at the rim: the cut is no edge */
const slopesOf = ({ data, width, height }: Pixels) => {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] =
      (0.299 * data[4 * i] +
        0.587 * data[4 * i + 1] +
        0.114 * data[4 * i + 2]) /
      255;
  }
  const gx = new Float32Array(gray.length);
  const gy = new Float32Array(gray.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const [nw, n, ne] = [
        gray[i - width - 1],
        gray[i - width],
        gray[i - width + 1],
      ];
      const [sw, s, se] = [
        gray[i + width - 1],
        gray[i + width],
        gray[i + width + 1],
      ];
      gx[i] = (ne + 2 * gray[i + 1] + se - nw - 2 * gray[i - 1] - sw) / 8;
      gy[i] = (sw + 2 * s + se - nw - 2 * n - ne) / 8;
    }
  }
  return { gx, gy };
};

/** the weighted mean of `a * b` in the window around every pixel */
const windowMean = (
  a: Float32Array,
  b: Float32Array,
  width: number,
  height: number
): Float32Array => {
  const rows = new Float32Array(a.length);
  const result = new Float32Array(a.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let d = -WINDOW_PX; d <= WINDOW_PX; d++) {
        if (x + d >= 0 && x + d < width) {
          const i = y * width + x + d;
          sum += WEIGHTS[d + WINDOW_PX] * a[i] * b[i];
        }
      }
      rows[y * width + x] = sum / WEIGHT_SUM;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let d = -WINDOW_PX; d <= WINDOW_PX; d++) {
        if (y + d >= 0 && y + d < height) {
          sum += WEIGHTS[d + WINDOW_PX] * rows[(y + d) * width + x];
        }
      }
      result[y * width + x] = sum / WEIGHT_SUM;
    }
  }
  return result;
};

/**
 * Moves a rough corner to where the edges around it meet (Förstner): each edge
 * pixel stands for a line along its edge, and the corner is closest to all of
 * them. The two edges of a drawn line pull equally, so it is the middle of the
 * lines that counts. Null when it runs off, there is no single corner then.
 */
const refine = (
  { gx, gy }: ReturnType<typeof slopesOf>,
  { width, height }: Pixels,
  rough: Point
): Point | null => {
  let { x, y } = rough;
  for (let step = 0; step < MAX_REFINE_STEPS; step++) {
    let [xx, xy, yy, bx, by] = [0, 0, 0, 0, 0];
    const left = Math.max(0, Math.ceil(x - WINDOW_PX));
    const right = Math.min(width - 1, Math.floor(x + WINDOW_PX));
    const top = Math.max(0, Math.ceil(y - WINDOW_PX));
    const bottom = Math.min(height - 1, Math.floor(y + WINDOW_PX));
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        const i = row * width + column;
        const dx = column - x;
        const dy = row - y;
        const weight = Math.exp(
          -(dx ** 2 + dy ** 2) / (2 * WINDOW_SIGMA_PX ** 2)
        );
        const wxx = weight * gx[i] * gx[i];
        const wxy = weight * gx[i] * gy[i];
        const wyy = weight * gy[i] * gy[i];
        xx += wxx;
        xy += wxy;
        yy += wyy;
        bx += wxx * dx + wxy * dy;
        by += wxy * dx + wyy * dy;
      }
    }
    const determinant = xx * yy - xy * xy;
    if (determinant <= 0) {
      return null;
    }
    const dx = (yy * bx - xy * by) / determinant;
    const dy = (xx * by - xy * bx) / determinant;
    x += dx;
    y += dy;
    if (Math.hypot(x - rough.x, y - rough.y) > WINDOW_PX) {
      return null;
    }
    if (Math.hypot(dx, dy) < REFINED_PX) {
      break;
    }
  }
  return { x, y };
};

/**
 * The line crossing or corner closest to `at`, if there is one within `radius`.
 * Positions are in pixels from the top left corner of the first pixel.
 */
export const nearestCrossing = (
  pixels: Pixels,
  at: Point,
  radius: number
): Point | null => {
  const { width, height } = pixels;
  const slopes = slopesOf(pixels);
  const xx = windowMean(slopes.gx, slopes.gx, width, height);
  const xy = windowMean(slopes.gx, slopes.gy, width, height);
  const yy = windowMean(slopes.gy, slopes.gy, width, height);
  // the smaller eigenvalue: how much changes even along the strongest edge
  const strengths = xx.map((value, i) => {
    const trace = value + yy[i];
    const determinant = value * yy[i] - xy[i] ** 2;
    return 4 * determinant < MIN_CROSSING * trace ** 2
      ? 0
      : (trace - Math.sqrt(Math.max(0, trace ** 2 - 4 * determinant))) / 2;
  });

  const isPeak = (x: number, y: number): boolean => {
    const strength = strengths[y * width + x];
    for (let dy = -PEAK_RADIUS_PX; dy <= PEAK_RADIUS_PX; dy++) {
      for (let dx = -PEAK_RADIUS_PX; dx <= PEAK_RADIUS_PX; dx++) {
        const [column, row] = [x + dx, y + dy];
        if (
          column >= 0 &&
          column < width &&
          row >= 0 &&
          row < height &&
          strengths[row * width + column] > strength
        ) {
          return false;
        }
      }
    }
    return true;
  };

  const found: { corner: Point; strength: number; distance: number }[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const strength = strengths[y * width + x];
      if (strength < MIN_STRENGTH || !isPeak(x, y)) {
        continue;
      }
      const refined = refine(slopes, pixels, { x, y });
      if (!refined) {
        continue;
      }
      // the middle of the first pixel is at 0.5
      const corner = { x: refined.x + 0.5, y: refined.y + 0.5 };
      const distance = Math.hypot(corner.x - at.x, corner.y - at.y);
      if (distance <= radius) {
        found.push({ corner, strength, distance });
      }
    }
  }
  const strongest = Math.max(0, ...found.map(({ strength }) => strength));
  return (
    found
      .filter(({ strength }) => strength >= MIN_RELATIVE_STRENGTH * strongest)
      .sort((a, b) => a.distance - b.distance)[0]?.corner ?? null
  );
};

/** `nearestCrossing` on a canvas, which is read only around `at` */
export const crossingOnCanvas = (
  canvas: HTMLCanvasElement,
  at: Point,
  radius: number
): Point | null => {
  const reach = radius + 2 * WINDOW_PX;
  const left = Math.max(0, Math.floor(at.x - reach));
  const top = Math.max(0, Math.floor(at.y - reach));
  const width = Math.min(canvas.width, Math.ceil(at.x + reach)) - left;
  const height = Math.min(canvas.height, Math.ceil(at.y + reach)) - top;
  const context = canvas.getContext("2d");
  if (!context || radius > MAX_RADIUS_PX || width < 1 || height < 1) {
    return null;
  }
  const corner = nearestCrossing(
    context.getImageData(left, top, width, height),
    { x: at.x - left, y: at.y - top },
    radius
  );
  return corner && { x: corner.x + left, y: corner.y + top };
};
