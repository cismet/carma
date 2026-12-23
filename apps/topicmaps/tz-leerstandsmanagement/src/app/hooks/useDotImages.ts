import { useEffect } from "react";
import type maplibregl from "maplibre-gl";

/** CSS pixels at zoom 16, as `circleRadius` */
const FILL_RADIUS = 10;
const RING_WIDTH = 4;
export const DOT_IMAGE_RADIUS = FILL_RADIUS + RING_WIDTH;
const PIXEL_RATIO = 4;

const DOT_IMAGE = /dot\|(#[0-9a-f]{6})\|(#[0-9a-f]{6})$/i;

/** the image name carries its colours */
export const dotImage = (fill: string, stroke: string) =>
  `dot|${fill}|${stroke}`;

const drawDot = (fill: string, stroke: string): ImageData | undefined => {
  const size = 2 * DOT_IMAGE_RADIUS * PIXEL_RATIO;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.translate(DOT_IMAGE_RADIUS, DOT_IMAGE_RADIUS);

  ctx.globalAlpha = 0.8;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, 0, FILL_RADIUS, 0, 2 * Math.PI);
  ctx.fill();

  ctx.globalAlpha = 1;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = RING_WIDTH;
  ctx.beginPath();
  ctx.arc(0, 0, FILL_RADIUS + RING_WIDTH / 2, 0, 2 * Math.PI);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
};

/** Draws the 3D dots on demand, because a rebuilt style loses its images. */
export const useDotImages = (map: maplibregl.Map | null) => {
  useEffect(() => {
    if (!map) return;
    const onMissing = ({ id }: maplibregl.MapStyleImageMissingEvent) => {
      // LibreMap prefixes the image name
      const [, fill, stroke] = DOT_IMAGE.exec(id) ?? [];
      const image = fill && stroke && drawDot(fill, stroke);
      if (image) map.addImage(id, image, { pixelRatio: PIXEL_RATIO });
    };
    map.on("styleimagemissing", onMissing);
    return () => {
      map.off("styleimagemissing", onMissing);
    };
  }, [map]);
};
