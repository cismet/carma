export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** a rectangle in pixels of the original image */
export type CropRect = Point & Size;

/** the way each arrow key points, y down */
export const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export const RESIZE_HANDLES = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
] as const;

export type ResizeHandle = (typeof RESIZE_HANDLES)[number];
export type DragMode = "draw" | "move" | ResizeHandle;

/** a smaller result is a click or a slip, not a selection */
const MIN_SIDE_PX = 10;

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

export const fullRect = ({ width, height }: Size): CropRect => ({
  x: 0,
  y: 0,
  width,
  height,
});

export const isFullRect = (rect: CropRect, image: Size): boolean =>
  rect.width === image.width && rect.height === image.height;

/** from the middle of one rectangle to that of another */
export const middleOffset = (from: CropRect, to: CropRect): Point => ({
  x: to.x + to.width / 2 - (from.x + from.width / 2),
  y: to.y + to.height / 2 - (from.y + from.height / 2),
});

/** `rect` as it lies once the image is turned clockwise in quarter `turns` */
export const turnRect = (
  rect: CropRect,
  image: Size,
  turns: number
): CropRect =>
  turns === 0
    ? rect
    : turnRect(
        {
          x: image.height - rect.y - rect.height,
          y: rect.x,
          width: rect.height,
          height: rect.width,
        },
        { width: image.height, height: image.width },
        turns - 1
      );

/**
 * The rectangle after a drag from `from` to `to`, always inside the image. A
 * side dragged past its opposite flips the rectangle; a result too small to be
 * meant leaves `rect` as it was.
 */
export const dragRect = (
  rect: CropRect,
  mode: DragMode,
  from: Point,
  to: Point,
  image: Size
): CropRect => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (mode === "move") {
    return {
      ...rect,
      x: Math.round(clamp(rect.x + dx, image.width - rect.width)),
      y: Math.round(clamp(rect.y + dy, image.height - rect.height)),
    };
  }

  let [x1, y1, x2, y2] = [
    rect.x,
    rect.y,
    rect.x + rect.width,
    rect.y + rect.height,
  ];
  if (mode === "draw") {
    [x1, y1, x2, y2] = [from.x, from.y, to.x, to.y];
  } else {
    if (mode.includes("w")) {
      x1 += dx;
    }
    if (mode.includes("e")) {
      x2 += dx;
    }
    if (mode.includes("n")) {
      y1 += dy;
    }
    if (mode.includes("s")) {
      y2 += dy;
    }
  }

  const left = Math.round(clamp(Math.min(x1, x2), image.width));
  const right = Math.round(clamp(Math.max(x1, x2), image.width));
  const top = Math.round(clamp(Math.min(y1, y2), image.height));
  const bottom = Math.round(clamp(Math.max(y1, y2), image.height));
  if (right - left < MIN_SIDE_PX || bottom - top < MIN_SIDE_PX) {
    return rect;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
};
