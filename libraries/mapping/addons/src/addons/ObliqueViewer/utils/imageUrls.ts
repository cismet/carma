import {
  PREVIEW_IMAGE_EXTENSION,
  type PreviewQualityLevel,
} from "../constants";
import type { CardinalDirection, ObliqueImageRecordMap } from "../types";
import { computeSiblingsByCardinal } from "./siblings";

export const getPreviewImageUrl = (
  previewPath: string,
  level: PreviewQualityLevel,
  imageId: string
): string => `${previewPath}/${level}/${imageId}.${PREVIEW_IMAGE_EXTENSION}`;

export const getImageUrls = (
  id: string | undefined,
  path: string | undefined,
  level: PreviewQualityLevel,
  downloadLevel?: PreviewQualityLevel
): { previewUrl: string | null; downloadUrl: string | null } => {
  if (!id || !path) {
    return { previewUrl: null, downloadUrl: null };
  }
  return {
    previewUrl: getPreviewImageUrl(path, level, id),
    downloadUrl: getPreviewImageUrl(path, downloadLevel ?? level, id),
  };
};

/** warms the browser cache for one url */
export const prefetchImage = (url: string | null | undefined): void => {
  if (!url) return;
  const img = new Image();
  img.decoding = "async";
  img.src = url;
};

/** warms the cache for the sibling one step further in the same direction */
export const prefetchSiblingPreviewFor = (
  imageId: string,
  dir: CardinalDirection,
  imageRecords: ObliqueImageRecordMap | null,
  previewPath: string,
  previewQualityLevel: PreviewQualityLevel
): void => {
  const rec = imageRecords?.get(imageId);
  if (!rec || !imageRecords) return;
  const sibling = computeSiblingsByCardinal(rec, imageRecords)[dir];
  if (!sibling) return;
  prefetchImage(
    getImageUrls(sibling.id, previewPath, previewQualityLevel).previewUrl
  );
};

/**
 * The name a downloaded image is saved under: the flight's year in front of
 * the image's own name, since the flights name their images differently and
 * the files say nothing about the year, e.g. `Schraegluftbild_2026_FW_25_4031.jpg`.
 */
export const obliqueDownloadName = (
  downloadUrl: string,
  seriesLabel: string | undefined
): string => {
  const file = downloadUrl.split("/").pop() || `${Date.now()}.jpg`;
  const series = seriesLabel?.trim().replace(/[^\w-]+/g, "-");
  return series
    ? `Schraegluftbild_${series}_${file}`
    : `Schraegluftbild_${file}`;
};

/**
 * The body as a blob, read chunk by chunk when the server sends the size,
 * so `onProgress` can tell the share received so far (0 to 1).
 */
const readBlobAsync = async (
  response: Response,
  onProgress?: (fraction: number) => void
): Promise<Blob> => {
  const total = Number(response.headers.get("Content-Length"));
  if (!onProgress || !response.body || !(total > 0)) return response.blob();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(Math.min(received / total, 1));
  }
  return new Blob(chunks as BlobPart[], {
    type: response.headers.get("Content-Type") ?? "",
  });
};

/**
 * Saves the file under `filename`. The image server is another origin, where
 * an `<a download>` would open the image instead of saving it, so the bytes
 * come through `fetch` and are saved from a blob.
 */
export const downloadAsBlobAsync = async (
  downloadUrl: string,
  filename?: string,
  onProgress?: (fraction: number) => void
): Promise<void> => {
  try {
    const response = await fetch(downloadUrl, { mode: "cors" });
    if (!response.ok) throw new Error("Network response was not ok");
    const blob = await readBlobAsync(response, onProgress);
    const blobUrl = window.URL.createObjectURL(blob);
    filename ??=
      downloadUrl.split("/").pop() || `oblique-image-${Date.now()}.jpg`;
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    link.click();
    window.URL.revokeObjectURL(blobUrl);
  } catch (error) {
    console.debug("[OBLIQUE] download failed", error);
  }
};
