const CM_PER_INCH = 2.54;
/** 72 and 96 are what programs write when they know nothing */
const MIN_SCAN_DPI = 100;

/** `unit` as in TIFF: 2 is per inch, 3 per centimetre, others say nothing */
export const scanDpi = (
  density: number,
  unit: number | undefined
): number | undefined => {
  const dpi =
    unit === 2 ? density : unit === 3 ? density * CM_PER_INCH : undefined;
  return dpi && Number.isFinite(dpi) && dpi >= MIN_SCAN_DPI ? dpi : undefined;
};

/** the resolution in a JPEG's JFIF header, which has to come first in the file */
export const jpegDpi = (header: DataView): number | undefined => {
  const isJfif =
    header.byteLength >= 16 &&
    header.getUint32(0) === 0xffd8ffe0 &&
    header.getUint32(6) === 0x4a464946;
  // JFIF counts the units from 1, TIFF from 2
  return isJfif
    ? scanDpi(header.getUint16(14), header.getUint8(13) + 1)
    : undefined;
};
