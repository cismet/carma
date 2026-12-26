import {
  ImageLevelStackPool,
  type ImagePyramidSource,
} from "@carma-commons/image-pyramid";

/** stacks kept for flipping back and forth between neighbouring photos */
const MAX_POOLED_IMAGES = 4;

let pool: ImageLevelStackPool | null = null;

/**
 * One pool for every preview the addon opens. The preview remounts per
 * photo, so a pool owned by it would drop the tiles of the photo just left.
 */
export const getObliquePyramidPool = (): ImageLevelStackPool => {
  pool ??= new ImageLevelStackPool({ maxImages: MAX_POOLED_IMAGES });
  return pool;
};

export const getAvifPyramidSource = (
  avifPyramidPath: string,
  imageId: string
): ImagePyramidSource => ({
  id: imageId,
  url: `${avifPyramidPath}/${imageId}.avif`,
  kind: "avif",
});
