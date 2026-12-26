import { useEffect, useMemo, useRef, useState, type FC } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import { Slider } from "antd";

import { PREVIEW_QUALITY, type PreviewQualityLevel } from "./constants";
import { usePreviewSizeSync } from "./hooks/usePreviewSizeSync";
import { useImageActionsClearOfControls } from "./hooks/useImageActionsClearOfControls";
import { usePreviewPan } from "./hooks/usePreviewPan";
import { useProgressivePreviewSource } from "./hooks/useProgressivePreviewSource";
import type {
  InteriorOrientationOffset,
  ObliqueBackdropLook,
  ObliqueCameraCalibration,
  ObliqueImagePreviewStyle,
} from "./types";
import { getPreviewImageUrl } from "./utils/imageUrls";
import { ImageActions } from "./ObliqueImagePreview.Actions";
import { Backdrop } from "./ObliqueImagePreview.Backdrop";
import { PreviewImage } from "./ObliqueImagePreview.PreviewImage";
import { PyramidImage } from "./ObliqueImagePreview.PyramidImage";
import { strings } from "./strings.de";

/**
 * Which way the image turns for a positive roll. Set against a building
 * edge in the browser; flip if the image turns away from the map.
 */
const PREVIEW_ROLL_SIGN = 1;

/** how long after the map comes to rest the backdrop fades to its calm look */
const CALM_DELAY_MS = 800;
const CALM_CONTRAST = 50;
const CALM_SATURATION = 50;

type ObliqueImagePreviewProps = {
  map: MaplibreMap;
  previewPath: string;
  /** where the photo's AVIF pyramid lives; without it the JPEG levels carry the preview */
  avifPyramidPath?: string;
  /**
   * Whether the JPEG levels exist. Without them the pyramid is the whole
   * preview and its shape comes from `camera`.
   */
  jpegPreviews: boolean;
  /** the image's camera, when the flight has calibrations */
  camera?: ObliqueCameraCalibration;
  /** tan of the half field of view along the sensor's long edge */
  scaleFactor?: number;
  imageId: string;
  /**
   * The photo itself, e.g. a dropped file's object url; it replaces the
   * flight's preview levels and pyramid
   */
  imageSrc?: string;
  qualityLevel: PreviewQualityLevel;
  /** a flight to the next image is running: the image is hidden until it lands */
  dimImage: boolean;
  /** the image's roll against a level camera, degrees */
  rollDeg: number;
  interiorOrientationOffsets?: InteriorOrientationOffset;
  style?: ObliqueImagePreviewStyle;
  backdropLook: ObliqueBackdropLook;
  /** the image at download quality, for the buttons on it; null without JPEG levels */
  downloadUrl: string | null;
  /** whether the server has that file; null while asking */
  downloadAvailable: boolean | null;
  onClose?: () => void;
  /**
   * A slider on the photo for its opacity, to hold it against the map
   * underneath; below full opacity the backdrop leaves the map untinted
   */
  opacityControl?: boolean;
};

/**
 * The preview: the image over the map, exactly where the camera sees it.
 *
 * The map underneath has been flown to the image's own pose, so the image
 * drawn at the camera's focal length and centred on the principal point
 * covers the same ground the map shows. The backdrop between them tints the
 * map and takes the click that closes the preview. The image comes in low
 * quality first and fades once the real one is there; while a flight to a
 * sibling runs it is hidden at once and fades in again on landing.
 */
export const ObliqueImagePreview: FC<ObliqueImagePreviewProps> = ({
  map,
  previewPath,
  avifPyramidPath,
  jpegPreviews,
  camera,
  scaleFactor,
  imageId,
  imageSrc,
  qualityLevel,
  dimImage,
  rollDeg,
  interiorOrientationOffsets = { xOffset: 0, yOffset: 0 },
  style,
  backdropLook,
  downloadUrl,
  downloadAvailable,
  onClose,
  opacityControl = false,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const [isVertical, setIsVertical] = useState(
    camera ? camera.widthPx < camera.heightPx : false
  );
  const [imageAspectRatio, setImageAspectRatio] = useState(
    camera ? camera.widthPx / camera.heightPx : 1
  );
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [shouldFadeIn, setShouldFadeIn] = useState(false);
  const [contrast, setContrast] = useState(backdropLook.contrast);
  const [saturation, setSaturation] = useState(backdropLook.saturation);

  const [photoOpacity, setPhotoOpacity] = useState(1);
  const opacity = opacityControl ? photoOpacity : undefined;
  const seeThrough = opacity !== undefined && opacity < 1;

  const [pyramidFailed, setPyramidFailed] = useState(false);
  // the photo's full pixel size, from the pyramid once it is open, else
  // from the camera's calibration
  const [pyramidNative, setPyramidNative] = useState<{
    imageId: string;
    width: number;
    height: number;
  } | null>(null);
  const nativeSize = useMemo(
    () =>
      pyramidNative?.imageId === imageId
        ? { width: pyramidNative.width, height: pyramidNative.height }
        : camera
        ? { width: camera.widthPx, height: camera.heightPx }
        : null,
    [pyramidNative, imageId, camera]
  );
  const usePyramid = !imageSrc && !!avifPyramidPath && !pyramidFailed;
  // the JPEG did not come (not written yet, or its server is down): the
  // pyramid goes on without waiting for it
  const [jpegFailed, setJpegFailed] = useState(false);
  const jpegCarries = (jpegPreviews || !!imageSrc) && !jpegFailed;

  // with a pyramid the JPEG is only the first thumbnail under it; without
  // one, or once it failed, the JPEG level carries the preview again
  const finalPreviewUrl = useMemo(
    () =>
      imageSrc ??
      (jpegPreviews
        ? getPreviewImageUrl(
            previewPath,
            usePyramid ? PREVIEW_QUALITY.LEVEL_6 : qualityLevel,
            imageId
          )
        : null),
    [imageSrc, jpegPreviews, previewPath, usePyramid, qualityLevel, imageId]
  );
  const progressiveSrc = useProgressivePreviewSource({
    finalPreviewUrl,
    previewPath: jpegPreviews && !imageSrc ? previewPath : undefined,
    imageId,
  });

  // the source is shown only once the browser has it, and its shape is read
  // off it then
  useEffect(() => {
    if (!progressiveSrc) return undefined;
    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (cancelled) return;
      setIsVertical(img.naturalWidth < img.naturalHeight);
      setImageAspectRatio(img.naturalWidth / img.naturalHeight);
      setLoadedSrc(progressiveSrc);
    };
    img.onerror = () => {
      if (cancelled) return;
      console.debug("[OBLIQUE] preview JPEG missing", progressiveSrc);
      setJpegFailed(true);
    };
    img.src = progressiveSrc;
    return () => {
      cancelled = true;
    };
  }, [progressiveSrc]);

  usePreviewSizeSync({
    map,
    rootRef,
    enabled: true,
    isVertical,
    imageAspectRatio,
    scaleFactor,
  });
  // after the size sync, so it reads the image where this frame puts it
  useImageActionsClearOfControls({ map, rootRef, enabled: true });

  // a tick after mounting, so the first appearance is a fade rather than a cut
  useEffect(() => {
    const timer = window.setTimeout(() => setShouldFadeIn(true), 50);
    return () => window.clearTimeout(timer);
  }, []);

  // the backdrop is lively while the map moves and calms down once it rests
  useEffect(() => {
    if (dimImage) {
      setContrast(backdropLook.contrast);
      setSaturation(backdropLook.saturation);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setContrast(CALM_CONTRAST);
      setSaturation(CALM_SATURATION);
    }, CALM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [dimImage, backdropLook.contrast, backdropLook.saturation]);

  const { xOffset, yOffset } = interiorOrientationOffsets;
  const { guardClick } = usePreviewPan({
    map,
    rootRef,
    backdropRef,
    enabled: !dimImage,
    layout: {
      isVertical,
      imageAspectRatio,
      scaleFactor,
      xOffset,
      yOffset,
      rollDeg: PREVIEW_ROLL_SIGN * rollDeg,
      nativeSize,
    },
  });
  const translate = `translate(${(xOffset - 0.5) * 100}%, ${
    (yOffset - 0.5) * 100
  }%)`;

  return (
    <div
      ref={rootRef}
      style={{ position: "absolute", inset: 0, overflow: "hidden" }}
      data-test-id="oblique-image-preview"
    >
      <Backdrop
        color={seeThrough ? "transparent" : style?.backdropColor}
        contrast={seeThrough ? 100 : contrast}
        brightness={seeThrough ? 100 : backdropLook.brightness}
        saturation={seeThrough ? 100 : saturation}
        interactive
        onClick={guardClick(onClose)}
        elementRef={backdropRef}
      />
      {loadedSrc && (
        <PreviewImage
          src={loadedSrc}
          alt={imageId}
          shown={!dimImage}
          fadeIn={shouldFadeIn && !dimImage}
          borderStyle={style?.border}
          boxShadowStyle={style?.boxShadow}
          translate={translate}
          rollDeg={PREVIEW_ROLL_SIGN * rollDeg}
          opacity={opacity}
        />
      )}
      {(loadedSrc || !jpegCarries) && usePyramid && avifPyramidPath && (
        <PyramidImage
          map={map}
          avifPyramidPath={avifPyramidPath}
          imageId={imageId}
          isVertical={isVertical}
          imageAspectRatio={imageAspectRatio}
          scaleFactor={scaleFactor}
          xOffset={xOffset}
          yOffset={yOffset}
          rollDeg={PREVIEW_ROLL_SIGN * rollDeg}
          shown={!dimImage}
          fadeIn={shouldFadeIn && !dimImage}
          onFailed={() => setPyramidFailed(true)}
          onNativeSize={(size) => setPyramidNative({ imageId, ...size })}
        />
      )}
      <ImageActions
        imageId={imageId}
        downloadUrl={jpegPreviews ? downloadUrl : null}
        downloadAvailable={downloadAvailable}
        xOffset={xOffset}
        yOffset={yOffset}
        shown={!dimImage && (loadedSrc !== null || !jpegCarries)}
        onClose={onClose}
        bottomCenter={
          opacityControl ? (
            <div className="pointer-events-auto flex h-8 w-64 items-center gap-3 rounded-lg bg-white/90 px-3 text-sm text-gray-700 shadow-md backdrop-blur-sm">
              <span className="whitespace-nowrap">{strings.photoOpacity}</span>
              <Slider
                className="!m-0 flex-1"
                min={0}
                max={100}
                value={Math.round(photoOpacity * 100)}
                onChange={(value: number) => setPhotoOpacity(value / 100)}
                tooltip={{ formatter: (value) => `${value ?? 0} %` }}
              />
            </div>
          ) : undefined
        }
      />
    </div>
  );
};
