import { useEffect, useRef, type CSSProperties, type FC } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import { drawImageLevels, type ImageRect } from "@carma-commons/image-pyramid";
import type { DevicePixels, Ratio } from "@carma-units";

import { previewSize } from "./hooks/usePreviewSizeSync";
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
};

/**
 * The photo at screen sharpness, streamed from its AVIF pyramid: only the
 * part of the photo inside the preview is loaded, at the level the display
 * density needs, coarser levels showing through until finer tiles arrive.
 *
 * It lies over the JPEG thumbnail in exactly the box the JPEG fills: centred
 * on the principal point, sized by the camera, turned by the roll. The
 * canvas is the bounding box of the preview turned back by the roll, so the
 * turned canvas still covers every corner. Every map frame re-reads the camera, so a wheel zoom refines the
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
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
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
  const redraw = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    const context = canvas?.getContext("2d");
    if (!canvas || !host || !context) return undefined;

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
      const roll = (rollDeg * Math.PI) / 180;
      const cos = Math.abs(Math.cos(roll));
      const sin = Math.abs(Math.sin(roll));
      const boxWidth = Math.ceil(hostWidth * cos + hostHeight * sin);
      const boxHeight = Math.ceil(hostWidth * sin + hostHeight * cos);
      const pixelWidth = Math.max(1, Math.round(boxWidth * ratio));
      const pixelHeight = Math.max(1, Math.round(boxHeight * ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      canvas.style.width = `${boxWidth}px`;
      canvas.style.height = `${boxHeight}px`;
      canvas.style.left = `${(hostWidth - boxWidth) / 2}px`;
      canvas.style.top = `${(hostHeight - boxHeight) / 2}px`;

      // CSS pixels per native pixel, and the image's top left in canvas CSS
      // pixels: the canvas centre is the screen centre, where the principal
      // point sits
      const cssPerNative = size.width / native.width;
      const left = boxWidth / 2 + (xOffset - 0.5) * size.width;
      const top = boxHeight / 2 + (yOffset - 0.5) * size.height;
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
    void stack.ready.then(schedule, schedule);
    schedule();

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      map.off("render", schedule);
      map.off("resize", schedule);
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
    transform: `rotate(${rollDeg}deg)`,
    transformOrigin: "50% 50%",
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
    <div style={wrapperStyle}>
      <canvas ref={canvasRef} style={canvasStyle} />
    </div>
  );
};
