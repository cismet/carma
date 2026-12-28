import type { Size } from "./crop-rect";

/** one page of a dropped scan; whoever holds it revokes `src` */
export type PlanImage = Size & { src: string; pageCount: number };

const decodedSize = async (src: string): Promise<Size> => {
  const img = new Image();
  img.src = src;
  await img.decode();
  if (!img.naturalWidth || !img.naturalHeight) {
    throw new Error("The image has no size");
  }
  return { width: img.naturalWidth, height: img.naturalHeight };
};

/** browsers do not show TIFF, so the page is decoded here and handed on as PNG */
const tiffPageToPng = async (file: File, page: number) => {
  const { fromBlob } = await import("geotiff");
  const tiff = await fromBlob(file);
  const image = await tiff.getImage(page);
  const width = image.getWidth();
  const height = image.getHeight();
  const rgb = await image.readRGB({ interleave: true });

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2d canvas context");
  }
  const pixels = context.createImageData(width, height);
  for (let i = 0, o = 0; o < pixels.data.length; i += 3, o += 4) {
    pixels.data[o] = rgb[i];
    pixels.data[o + 1] = rgb[i + 1];
    pixels.data[o + 2] = rgb[i + 2];
    pixels.data[o + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);

  const png = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve)
  );
  if (!png) {
    throw new Error("The TIFF page could not be converted");
  }
  return { png, pageCount: await tiff.getImageCount() };
};

/** `page` counts from 0 and only matters for TIFF */
export const loadPlanImage = async (
  file: File,
  page: number
): Promise<PlanImage> => {
  const { png, pageCount } =
    file.type === "image/tiff"
      ? await tiffPageToPng(file, page)
      : { png: file, pageCount: 1 };
  const src = URL.createObjectURL(png);
  try {
    return { src, pageCount, ...(await decodedSize(src)) };
  } catch (error) {
    URL.revokeObjectURL(src);
    throw error;
  }
};
