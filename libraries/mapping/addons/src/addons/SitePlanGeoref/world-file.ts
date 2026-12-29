import type { CropRect } from "./crop-rect";
import { planToUtm, type PlanPlacement } from "./placement";

/** the usual rule: first and last letter of the extension and a w, jpg to jgw */
export const worldFileName = (imageName: string): string =>
  imageName.replace(/\.(\w)\w*(\w)$/, (_, first: string, last: string) =>
    `.${first}${last}w`.toLowerCase()
  );

/**
 * Where the whole original image lies in EPSG:25832, for QGIS and ArcGIS;
 * `placement` describes only `rect`, the part of it that is on the map.
 *
 * shortcut: pixels are counted as the browser shows the image, wrong for a JPEG
 * turned by its EXIF orientation, handle it when such scans turn up
 */
export const worldFile = (placement: PlanPlacement, rect: CropRect): string => {
  const { metersPerPixel, rotation } = placement;
  const angle = (rotation * Math.PI) / 180;
  const along = metersPerPixel * Math.cos(angle);
  const across = -metersPerPixel * Math.sin(angle);
  // the format wants the middle of the top left pixel, not its corner
  const [east, north] = planToUtm(placement, {
    x: 0.5 - rect.x - rect.width / 2,
    y: 0.5 - rect.y - rect.height / 2,
  });
  // one step to the right (east, north), one step down (east, north), origin
  return [along, across, across, -along, east, north]
    .map((value) => `${value.toFixed(10)}\n`)
    .join("");
};

/** hands the world file for the scan to the browser to save */
export const downloadWorldFile = (
  imageName: string,
  placement: PlanPlacement,
  rect: CropRect
) => {
  const url = URL.createObjectURL(
    // a text type would make some browsers append .txt
    new Blob([worldFile(placement, rect)], { type: "application/octet-stream" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = worldFileName(imageName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
