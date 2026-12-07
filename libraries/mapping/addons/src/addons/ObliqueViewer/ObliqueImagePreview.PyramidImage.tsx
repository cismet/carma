import { useEffect, useRef, type CSSProperties, type FC } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import { drawImageLevels, type ImageRect } from "@carma-commons/image-pyramid";
import type { DevicePixels, Ratio } from "@carma-units";

import { previewSize } from "./hooks/usePreviewSizeSync";
import { onPhotoScale, readPreviewPan } from "./utils/previewPan";
import { getAvifPyramidSource, getObliquePyramidPool } from "./utils/avifPyramid";

type PyramidImageProps = {
  map: MaplibreMap;
  avifPyramidPath: string;
  imageId: string;
  /** the same shape the JPEG underneath has, so both cover one box */
  isVertical: boolean;
  imageAspectRatio: number;
  /** tan of the half field of view along the long edge, as for the JPEG */
  scaleFactor?: number;
  /** principal point offsets as fractions of the image, as for the JPEG */
  xOffset: number;
  yOffset: number;
  /** turns the image about the screen centre, degrees */
  rollDeg: number;
  shown: boolean;
  fadeIn: boolean;
  /** the pyramid could not be read; the JPEG has to carry the preview */
  onFailed: () => void;
  /** the photo's full size in pixels, once the pyramid knows it */
  onNativeSize?: (size: { width: number; height: number }) => void;
};

/**
 * The photo at screen sharpness, streamed from its AVIF pyramid: only the
 * part of the photo inside the preview is loaded, at the level the display
 * density needs, coarser levels showing through until finer tiles arrive.
 *
 * It lies over the JPEG thumbnail in exactly the box the JPEG fills: centred
 * on the principal point (the screen centre shifted by the pan), sized by
 * the camera, turned by the roll about that point. The canvas is the
 * bounding box of the screen turned back by the roll about the principal
 * point, so the turned canvas still covers every corner. Every map frame re-reads the camera, so a wheel zoom refines the
 * photo without a React render.
 */
export const PyramidImage: FC<PyramidImageProps> = ({
  map,
  avifPyramidPath,
  imageId,
  isVertical,
  imageAspectRatio,
  scaleFactor,
  xOffset,
  yOffset,
  rollDeg,
  shown,
  fadeIn,
  onFailed,
  onNativeSize,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const layout = useRef({
    isVertical,
    imageAspectRatio,
    scaleFactor,
    xOffset,
    yOffset,
    rollDeg,
  });
  layout.current = {
    isVertical,
    imageAspectRatio,
    scaleFactor,
    xOffset,
    yOffset,
    rollDeg,
  };
  const failed = useRef(onFailed);
  failed.current = onFailed;
  const nativeSize = useRef(onNativeSize);
  nativeSize.current = onNativeSize;
  const redraw = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    const host = canvas?.parentElement;
    const context = canvas?.getContext("2d");
    if (!canvas || !wrapper || !host || !context) return undefined;

    const pool = getObliquePyramidPool();
    const { stack, release } = pool.acquire(
      getAvifPyramidSource(avifPyramidPath, imageId)
    );
    // The preview usually shows the whole photo, so the next finer level's
    // ROI is the whole finer level: with the plan's default, opening one
    // photo pulled nearly the full file and decoded it. A wheel zoom makes
    // the finer level the target and loads it then. A level may be drawn up
    // to 1.5 times enlarged before the next finer one is fetched.
    stack.configure({ prefetchFiner: false, maxUpscale: 1.5 });
    let frame: number | undefined;
    let reportedFailure = false;
    let reportedNative = false;

    const draw = () => {
      frame = undefined;
      if (stack.error) {
        if (!reportedFailure) {
          reportedFailure = true;
          console.debug("[OBLIQUE PYRAMID] falling back to JPEG", {
            imageId,
            error: stack.error,
          });
          failed.current();
        }
        return;
      }
      const native = stack.pyramid?.native;
      if (native && !reportedNative) {
        reportedNative = true;
        nativeSize.current?.({ width: native.width, height: native.height });
      }
      const {
        isVertical,
        imageAspectRatio,
        scaleFactor,
        xOffset,
        yOffset,
        rollDeg,
      } = layout.current;
      const size = previewSize(map, isVertical, imageAspectRatio, scaleFactor);
      if (!native || !size) return;

      const ratio = window.devicePixelRatio || 1;
      const hostWidth = Math.max(1, host.clientWidth);
      const hostHeight = Math.max(1, host.clientHeight);
      // the principal point on the screen, which the wrapper turns about
      const pan = readPreviewPan(map);
      const principalX = hostWidth / 2 + pan.x;
      const principalY = hostHeight / 2 + pan.y;
      wrapper.style.transformOrigin = `${principalX}px ${principalY}px`;
      // the screen's corners seen from the principal point, turned back by
      // the roll: their bounding box is what the turned canvas must cover
      const roll = (rollDeg * Math.PI) / 180;
      const cos = Math.cos(roll);
      const sin = Math.sin(roll);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [cornerX, cornerY] of [
        [0, 0],
        [hostWidth, 0],
        [0, hostHeight],
        [hostWidth, hostHeight],
      ]) {
        const dx = cornerX - principalX;
        const dy = cornerY - principalY;
        const x = dx * cos + dy * sin;
        const y = -dx * sin + dy * cos;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      minX = Math.floor(minX);
      minY = Math.floor(minY);
      const boxWidth = Math.ceil(maxX) - minX;
      const boxHeight = Math.ceil(maxY) - minY;
      const pixelWidth = Math.max(1, Math.round(boxWidth * ratio));
      const pixelHeight = Math.max(1, Math.round(boxHeight * ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      canvas.style.width = `${boxWidth}px`;
      canvas.style.height = `${boxHeight}px`;
      canvas.style.left = `${principalX + minX}px`;
      canvas.style.top = `${principalY + minY}px`;

      // CSS pixels per native pixel, and the image's top left in canvas CSS
      // pixels: the principal point lies at -minX, -minY in the canvas
      const cssPerNative = size.width / native.width;
      const left = -minX + (xOffset - 0.5) * size.width;
      const top = -minY + (yOffset - 0.5) * size.height;
      const visible: ImageRect = {
        x: (-left / cssPerNative) as DevicePixels,
        y: (-top / cssPerNative) as DevicePixels,
        width: (boxWidth / cssPerNative) as DevicePixels,
        height: (boxHeight / cssPerNative) as DevicePixels,
      };
      stack.setView(
        { visible, density: (cssPerNative * ratio) as Ratio },
        Math.ceil(hostWidth * ratio) * Math.ceil(hostHeight * ratio)
      );
      drawImageLevels(
        context,
        stack,
        { originX: visible.x, originY: visible.y, scale: cssPerNative * ratio },
        { width: pixelWidth, height: pixelHeight }
      );
    };
    const schedule = () => {
      frame ??= requestAnimationFrame(draw);
    };

    redraw.current = schedule;
    const unsubscribe = stack.subscribe(schedule);
    map.on("render", schedule);
    map.on("resize", schedule);
    const stopScale = onPhotoScale(map, schedule);
    void stack.ready.then(schedule, schedule);
    schedule();

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      map.off("render", schedule);
      map.off("resize", schedule);
      stopScale();
      unsubscribe();
      redraw.current = null;
      release();
    };
  }, [map, avifPyramidPath, imageId]);

  // the layout lives in a ref the frame reads; a change without a map frame
  // still has to reach the canvas
  useEffect(() => {
    redraw.current?.();
  }, [isVertical, imageAspectRatio, scaleFactor, xOffset, yOffset, rollDeg]);

  const wrapperStyle: CSSProperties = {
    position: "absolute",
    inset: 0,
    // turned about the principal point; its origin is set on every frame
    transform: `rotate(${rollDeg}deg)`,
    pointerEvents: "none",
    zIndex: 3,
  };
  const canvasStyle: CSSProperties = {
    position: "absolute",
    pointerEvents: "none",
    opacity: shown ? 1 : 0,
    transition: fadeIn ? "opacity 0.8s linear" : "opacity 0s linear",
  };
  return (
    <div ref={wrapperRef} style={wrapperStyle}>
      <canvas ref={canvasRef} style={canvasStyle} />
    </div>
  );
};
