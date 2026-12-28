import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faImages, faPlane } from "@fortawesome/free-solid-svg-icons";
import { Button, message, Tooltip } from "antd";
import type { MapMouseEvent } from "maplibre-gl";
import type { Position } from "geojson";

import { Easing } from "@carma-commons/math";
import { getProj4Converter } from "@carma-geo/proj";
import {
  Control,
  ControlButtonStyler,
} from "@carma-mapping/map-controls-layout";

import { AppHeaderControl } from "../../lib/AppHeaderControl";
import { stageHostOf } from "../comparing/stage/stage-host";
import type { AddonComponentProps } from "../../lib/registry";
import {
  DEFAULT_CONTROL_ORDER,
  DEFAULT_CONTROL_POSITION,
  resolveDatasets,
  type ObliqueViewerConfig,
} from "./config";
import { useActiveDirection } from "./hooks/useActiveDirection";
import { useAdhocFootprintLayers } from "./hooks/useAdhocFootprintLayers";
import { useFootprintLayer } from "./hooks/useFootprintLayer";
import { useFovWheelZoom } from "./hooks/useFovWheelZoom";
import { useImageFileAvailable } from "./hooks/useImageFileAvailable";
import { useNearestImage } from "./hooks/useNearestImage";
import { useObliqueCameraMode } from "./hooks/useObliqueCameraMode";
import { useObliqueData } from "./hooks/useObliqueData";
import { useObliqueDirectionKeybindings } from "./hooks/useObliqueDirectionKeybindings";
import { usePreviewRefit } from "./hooks/usePreviewRefit";
import { useObliqueViewerActions } from "./oblique-actions";
import { ObliqueImagePreview } from "./ObliqueImagePreview";
import { ObliqueOverlay } from "./ObliqueOverlay";
import { strings } from "./strings.de";
import type {
  CardinalDirection,
  NearestObliqueImageRecord,
  ObliqueDataset,
  ObliqueImageRecord,
} from "./types";
import {
  DroppedImageError,
  dragHasFiles,
  jpegOfDrop,
  loadDroppedImage,
  type DroppedImage,
} from "./utils/droppedImage";
import { computeDroppedFootprint } from "./utils/droppedFootprint";
import {
  flyToPose,
  poseOf,
  resolveCameraAltitude,
  settleToView,
} from "./utils/flyToImage";
import { fitPreviewFov, fovKeepingZoom } from "./utils/previewFit";
import { keepOutlineClearOfControls } from "./utils/outlineFit";
import { findMatchingFeature, isPointInRing } from "./utils/footprints";
import { getImageUrls, prefetchSiblingPreviewFor } from "./utils/imageUrls";
import {
  nearestStripBearingDeg,
  restoreCenterOnGround,
  setFov,
  turnTo,
  type CameraView,
} from "./utils/obliqueCamera";
import {
  CARDINALS_CLOCKWISE,
  degToRad,
  getHeadingFromCardinalDirection,
  radToDeg,
  rotateCardinal,
  zeroToTwoPi,
} from "./utils/orientation";
import {
  computeSiblingsByCardinal,
  emptySiblingsByCardinal,
} from "./utils/siblings";

/**
 * The engine of the Schrägluftbild viewer on the MapLibre map.
 *
 * While on, it loads the flight's metadata, brings the camera to the
 * flight's height, finds the image nearest the map centre in the sector the camera
 * looks into, draws that image's footprint, and answers the ribbon's
 * requests: turning to another sector, flying to the image and showing it
 * as a preview aligned with the camera, stepping to a sibling. It draws no
 * panel of its own: the row in the layer bar and the ribbon under it live
 * in the host and read the `obliqueViewer` channel.
 */

const ON_COLOR = "#1677ff";
const OFF_COLOR = "#000000";

/** a key press is taken after the last of a quick run of them */
const SIBLING_MOVE_DEBOUNCE_MS = 200;

/**
 * One object for "no config", so a bare declaration resolves to one dataset
 * rather than a fresh one per render, which would restart every effect
 * keyed on it.
 */
const EMPTY_CONFIG: ObliqueViewerConfig = {};

/**
 * The series the dropped photos make up: no flight behind it, only the
 * photos dropped since the page loaded, with their footprints in yellow
 */
const ADHOC_SERIES_ID = "adhoc";

/** how long the camera takes to come level after a dropped photo */
const LEVEL_ROLL_MS = 300;

/** a dropped photo kept for the ad hoc series, with its ground ring once known */
type AdhocEntry = { image: DroppedImage; ring: Position[] | null };

/** the camera key a dropped photo goes by in the preview's fitting */
const DROPPED_CAMERA_ID = "dropped";

/**
 * The flight as the preview fitting sees a dropped photo: its own lens,
 * size and principal point under the one camera key.
 */
const datasetForDropped = (
  dataset: ObliqueDataset,
  image: DroppedImage
): ObliqueDataset => ({
  ...dataset,
  previewScaleFactor: image.scaleFactor,
  cameras: undefined,
  sensorSizes: {
    [DROPPED_CAMERA_ID]: { widthPx: image.widthPx, heightPx: image.heightPx },
  },
  interiorOrientationOffsets: { [DROPPED_CAMERA_ID]: image.offsets },
});

/** a record as the selection, the way the nearest search reports one */
const recordAsSelection = (
  record: ObliqueImageRecord
): NearestObliqueImageRecord => ({
  record,
  distanceOnGround: 0,
  distanceToCamera: 0,
  imageCenter: {
    x: record.x,
    y: record.y,
    longitude: record.centerWGS84[0],
    latitude: record.centerWGS84[1],
    cardinal: record.sector,
  },
});

export const ObliqueViewer = ({
  config,
  libreMap,
}: AddonComponentProps<"obliqueViewer">) => {
  const viewerConfig = config ?? EMPTY_CONFIG;
  const {
    showControl = true,
    controlPosition = DEFAULT_CONTROL_POSITION,
    controlOrder = DEFAULT_CONTROL_ORDER,
    showHeaderControl = true,
    headerControlOrder = 0,
    heightDatum = "dhhn2016",
    heightOffset = 0,
  } = viewerConfig;
  const datasets = useMemo(() => resolveDatasets(viewerConfig), [viewerConfig]);

  const {
    seriesId,
    isOn,
    panelOpen,
    previewVisible,
    isBusy,
    previewQuality,
    backdropLook,
    activeDirection,
    request,
    toggle,
    publish,
    setSeries,
    clearRequest,
  } = useObliqueViewerActions();

  // the ad hoc series keeps the flight that ran before it for the camera
  // and the look; its images are the dropped photos
  const isAdhoc = seriesId === ADHOC_SERIES_ID;
  const isAdhocRef = useRef(isAdhoc);
  isAdhocRef.current = isAdhoc;
  const realSeriesIdRef = useRef<string | null>(isAdhoc ? null : seriesId);
  if (!isAdhoc) realSeriesIdRef.current = seriesId;
  const realSeriesId = isAdhoc ? realSeriesIdRef.current : seriesId;

  // the flight the user chose in the ribbon, the first one by default
  const dataset = useMemo(
    () => datasets.find(({ id }) => id === realSeriesId) ?? datasets[0],
    [datasets, realSeriesId]
  );

  /** the photos dropped since the page loaded, newest last */
  const [adhocEntries, setAdhocEntries] = useState<AdhocEntry[]>([]);
  const adhocEntriesRef = useRef(adhocEntries);
  adhocEntriesRef.current = adhocEntries;
  /** a photo dropped again under the same name replaces the earlier one */
  const addAdhocImage = useCallback((image: DroppedImage) => {
    setAdhocEntries((entries) => {
      const previous = entries.find((entry) => entry.image.id === image.id);
      if (previous) URL.revokeObjectURL(previous.image.src);
      return [
        ...entries.filter((entry) => entry !== previous),
        { image, ring: null },
      ];
    });
  }, []);
  useEffect(
    () => () =>
      adhocEntriesRef.current.forEach(({ image }) =>
        URL.revokeObjectURL(image.src)
      ),
    []
  );
  const hasAdhoc = adhocEntries.length > 0;
  const converter = useMemo(
    () => getProj4Converter(dataset.crs, "EPSG:4326"),
    [dataset.crs]
  );
  const seriesOptions = useMemo(
    () => [
      ...datasets.map(({ id, label, title }) => ({ id, label, title })),
      ...(hasAdhoc
        ? [
            {
              id: ADHOC_SERIES_ID,
              label: strings.adhocSeriesLabel,
              title: strings.adhocSeriesTitle,
            },
          ]
        : []),
    ],
    [datasets, hasAdhoc]
  );
  const jpegPreviews = dataset.jpegPreviews !== false;
  useEffect(() => {
    publish({ seriesOptions, jpegPreviews });
  }, [publish, seriesOptions, jpegPreviews]);

  const running = isOn && libreMap !== null;

  // the flight's metadata, fetched once and kept
  const { data, isLoading, isAllDataReady, error } = useObliqueData(
    dataset,
    converter,
    running
  );
  useEffect(() => {
    publish({ isLoading, isAllDataReady, error });
  }, [publish, isLoading, isAllDataReady, error]);

  // the camera: at browsing height while on, handed back when off
  const { phase } = useObliqueCameraMode({
    map: libreMap,
    enabled: running,
    dataset,
    wheelZoomsMap: !previewVisible,
  });
  const browsing = running && phase === "active";

  // a turn or a flight under way; the ribbon holds its buttons meanwhile
  const busyRef = useRef(false);
  const setBusy = useCallback(
    (next: boolean) => {
      busyRef.current = next;
      publish({ isBusy: next });
    },
    [publish]
  );
  const previewVisibleRef = useRef(previewVisible);
  previewVisibleRef.current = previewVisible;

  // the image under the map centre, or the one flown to
  const [selectedImage, setSelectedImage] =
    useState<NearestObliqueImageRecord | null>(null);
  const selectedImageRef = useRef(selectedImage);
  selectedImageRef.current = selectedImage;
  const selectedImageId = selectedImage?.record.id ?? null;
  /** the preview image is hidden while a flight to the next one runs */
  const [dimImage, setDimImage] = useState(false);
  /**
   * A photo dropped onto the map, shown instead of the selected image while
   * the preview is up; `pendingDrop` waits for the viewer to be on
   */
  const [droppedImage, setDroppedImage] = useState<DroppedImage | null>(null);
  const [pendingDrop, setPendingDrop] = useState<DroppedImage | null>(null);
  const droppedImageRef = useRef(droppedImage);
  droppedImageRef.current = droppedImage;
  /** the ad hoc photo the ribbon's plane flies into */
  const lastAdhocSrcRef = useRef<string | null>(null);
  const droppedDataset = useMemo(
    () => (droppedImage ? datasetForDropped(dataset, droppedImage) : null),
    [dataset, droppedImage]
  );
  /** the last sibling step's direction, to prefetch one further on arrival */
  const lastMoveDirRef = useRef<CardinalDirection | null>(null);

  useEffect(() => {
    if (running) return;
    setSelectedImage(null);
    setDroppedImage(null);
    setDimImage(false);
    setBusy(false);
  }, [running, setBusy]);

  const refreshSearch = useNearestImage({
    map: libreMap,
    enabled: browsing && !isBusy,
    dataset,
    data,
    converter,
    locked: previewVisible || isBusy || isAdhoc,
    selectedImageId,
    onSelect: setSelectedImage,
  });

  const previewQualityLevel =
    previewQuality === "hq"
      ? dataset.hqQualityLevel
      : dataset.previewQualityLevel;

  const { downloadUrl } = useMemo(
    () =>
      jpegPreviews
        ? getImageUrls(
            selectedImageId ?? undefined,
            dataset.previewPath,
            dataset.previewQualityLevel,
            dataset.downloadQualityLevel
          )
        : { downloadUrl: null },
    [selectedImageId, dataset, jpegPreviews]
  );
  // asked only while something shows the buttons, not for every image
  // the map passes while browsing
  const downloadAvailable = useImageFileAvailable(
    downloadUrl,
    running && (previewVisible || panelOpen)
  );
  useEffect(() => {
    publish({
      selectedImageId,
      selectedCameraId: selectedImage?.record.cameraId ?? null,
      downloadUrl,
      downloadAvailable,
    });
  }, [publish, selectedImageId, selectedImage, downloadUrl, downloadAvailable]);

  // the sector the camera looks into
  const onDirectionChange = useCallback(
    (direction: CardinalDirection | null) =>
      publish({ activeDirection: direction }),
    [publish]
  );
  useActiveDirection({
    map: libreMap,
    enabled: browsing,
    headingOffsetDeg: dataset.headingOffsetDeg,
    busy: isBusy || previewVisible,
    onChange: onDirectionChange,
  });

  // the neighbours of the selected image
  const siblings = useMemo(
    () =>
      selectedImage && data
        ? computeSiblingsByCardinal(selectedImage.record, data.imageRecords)
        : emptySiblingsByCardinal(),
    [selectedImage, data]
  );
  useEffect(() => {
    const siblingIds: Partial<Record<CardinalDirection, string>> = {};
    for (const direction of CARDINALS_CLOCKWISE) {
      const sibling = siblings[direction];
      if (sibling) siblingIds[direction] = sibling.id;
    }
    publish({ siblingIds });
  }, [publish, siblings]);

  // the footprint on the ground
  useFootprintLayer({
    map: libreMap,
    enabled: running,
    footprintData: data?.footprintData ?? null,
    selectedImageId,
    locked: previewVisible || isBusy,
    style: dataset.footprintsStyle,
    fadeOut: dataset.animations.outlineFadeOut,
  });

  // with the preview open, the wheel narrows and widens the view instead of
  // zooming; without it, the map's own wheel zoom runs
  useFovWheelZoom({
    map: libreMap,
    enabled: browsing && previewVisible,
    minFovDeg: dataset.minFovDeg,
    maxFovDeg: dataset.maxFovDeg,
    busyRef,
  });
  // the ribbon opening, closing or growing over the open preview refits it
  usePreviewRefit({
    map: libreMap,
    enabled: browsing && previewVisible && !isBusy,
    dataset: droppedDataset ?? dataset,
    cameraId: droppedImage
      ? DROPPED_CAMERA_ID
      : selectedImage?.record.cameraId ?? null,
  });

  /** fly the camera to an image's pose; settles when it has landed */
  const flyTo = useCallback(
    async (
      record: ObliqueImageRecord,
      animation: typeof dataset.animations.flyToNextImage,
      dynamicDuration: boolean,
      /** the fov to land at; the current one when left out */
      fovDeg?: number
    ) => {
      if (!libreMap) return;
      setBusy(true);
      try {
        const pose = poseOf(record, dataset);
        const altitude = await resolveCameraAltitude(
          record,
          heightDatum,
          heightOffset
        );
        await flyToPose(libreMap, pose, altitude, animation, {
          dynamicDuration,
          fovDeg,
        }).done;
      } catch (flightError) {
        console.error("[OBLIQUE] the flight to the image failed", flightError);
      } finally {
        setBusy(false);
      }
    },
    [libreMap, dataset, heightDatum, heightOffset, setBusy]
  );

  // the fov the preview was opened from; closing it goes back to it, and
  // the camera stays where the preview left it
  const previewReturnFovRef = useRef<number | null>(null);
  useEffect(() => {
    if (!running) previewReturnFovRef.current = null;
  }, [running]);

  /**
   * back from an image's pose to browsing: centre on the ground, then the
   * view, then the image's outline slid clear of the controls on top
   */
  const settleToBrowsing = useCallback(
    async (view: Partial<CameraView>, outline?: readonly Position[]) => {
      if (!libreMap) return;
      setBusy(true);
      try {
        restoreCenterOnGround(libreMap);
        await settleToView(libreMap, view).done;
        if (outline) await keepOutlineClearOfControls(libreMap, outline);
      } finally {
        setBusy(false);
      }
      refreshSearch({ immediate: true });
    },
    [libreMap, setBusy, refreshSearch]
  );

  /**
   * back to browsing where the camera is, at the fov from before the preview.
   * The fov switches in one frame, while the photo still covers the map: an
   * animated fov at a fixed zoom is a dolly zoom, and reads as a tilt.
   */
  const leavePreviewPose = useCallback(() => {
    const fovDeg = previewReturnFovRef.current;
    previewReturnFovRef.current = null;
    if (fovDeg === null || !libreMap) return;
    restoreCenterOnGround(libreMap);
    setFov(libreMap, fovDeg);
    refreshSearch({ immediate: true });
  }, [libreMap, refreshSearch]);

  /**
   * The dropped photo's ground ring, once per photo: worked out at the first
   * rest of the map once the camera has landed on the pose, while the
   * preview is still up, so the terrain around is loaded and the ring is
   * there when the preview closes
   */
  const footprintPendingRef = useRef(new Set<string>());
  const updateAdhocFootprint = useCallback(
    (image: DroppedImage) => {
      if (!libreMap) return;
      const known = adhocEntriesRef.current.find(
        (entry) => entry.image.src === image.src
      );
      if (!known || known.ring) return;
      if (footprintPendingRef.current.has(image.src)) return;
      footprintPendingRef.current.add(image.src);
      const map = libreMap;
      map.once("idle", () => {
        footprintPendingRef.current.delete(image.src);
        const started = performance.now();
        const ring = computeDroppedFootprint(
          map,
          image,
          image.z + heightOffset
        );
        console.debug(
          "[OBLIQUE DROP] footprint",
          image.id,
          `${Math.round(performance.now() - started)} ms`,
          ring ? `${ring.length} points` : "no terrain"
        );
        if (!ring) return;
        setAdhocEntries((entries) =>
          entries.map((entry) =>
            entry.image.src === image.src ? { ...entry, ring } : entry
          )
        );
      });
      map.triggerRepaint();
    },
    [libreMap, heightOffset]
  );

  /**
   * Back to browsing from a dropped photo: the camera stays at the photo's
   * pose and field of view, so the map is what the photo covered; only the
   * roll comes back to level
   */
  const leaveDroppedPose = useCallback(() => {
    previewReturnFovRef.current = null;
    if (!libreMap) return;
    restoreCenterOnGround(libreMap);
    if (Math.abs(libreMap.getRoll()) > 1e-3) {
      libreMap.easeTo({
        roll: 0,
        duration: LEVEL_ROLL_MS,
        easing: Easing.QUADRATIC_IN_OUT,
        essential: true,
      });
    }
    refreshSearch({ immediate: true });
  }, [libreMap, refreshSearch]);

  const droppedBoxRef = useRef<HTMLDivElement>(null);
  const closingDroppedRef = useRef(false);

  const closePreview = useCallback(() => {
    if (!previewVisibleRef.current) return;
    const dropped = droppedImageRef.current;
    if (!dropped) {
      publish({ previewVisible: false });
      setDimImage(false);
      setDroppedImage(null);
      leavePreviewPose();
      return;
    }
    // The dropped photo goes at once: hidden in this frame, and everything
    // else (the React teardown, the camera, the map's render after it) two
    // frames later, once the frame without the photo is on screen
    if (closingDroppedRef.current) return;
    closingDroppedRef.current = true;
    const box = droppedBoxRef.current;
    if (box) box.style.visibility = "hidden";
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        closingDroppedRef.current = false;
        if (!previewVisibleRef.current || droppedImageRef.current !== dropped) {
          if (box) box.style.visibility = "";
          return;
        }
        publish({ previewVisible: false });
        setDimImage(false);
        setDroppedImage(null);
        leaveDroppedPose();
        updateAdhocFootprint(dropped);
      })
    );
  }, [publish, leavePreviewPose, leaveDroppedPose, updateAdhocFootprint]);

  /**
   * Fly into a dropped photo and show it over the map, as the preview of a
   * flight's image. A preview already up stays up, dark during the flight.
   */
  const showDroppedImage = useCallback(
    async (image: DroppedImage) => {
      if (!libreMap || busyRef.current) return;
      const withPreview = previewVisibleRef.current;
      if (!withPreview) {
        previewReturnFovRef.current = libreMap.getVerticalFieldOfView();
      }
      setSelectedImage(null);
      setDroppedImage(image);
      lastAdhocSrcRef.current = image.src;
      setDimImage(withPreview);
      const fovDeg =
        fitPreviewFov(
          libreMap,
          datasetForDropped(dataset, image),
          DROPPED_CAMERA_ID
        ) ?? undefined;
      setBusy(true);
      try {
        // the pose's height is DHHN2016, the frame the terrain is in
        await flyToPose(
          libreMap,
          image.pose,
          image.z + heightOffset,
          dataset.animations.flyToExteriorOrientation,
          { dynamicDuration: true, fovDeg, roll: true }
        ).done;
      } catch (flightError) {
        console.error(
          "[OBLIQUE DROP] the flight to the photo failed",
          flightError
        );
      } finally {
        setBusy(false);
      }
      setDimImage(false);
      publish({ previewVisible: true });
      updateAdhocFootprint(image);
    },
    [libreMap, dataset, heightOffset, setBusy, publish, updateAdhocFootprint]
  );

  // a photo with its camera pose in the metadata, dropped anywhere on the
  // map or the preview; the viewer switches on for it if it is off
  const isOnRef = useRef(isOn);
  isOnRef.current = isOn;
  useEffect(() => {
    if (!libreMap) return undefined;
    const target = stageHostOf(libreMap);
    const onDragOver = (e: DragEvent) => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onDrop = (e: DragEvent) => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      const file = jpegOfDrop(e);
      if (!file) {
        void message.warning(strings.dropOnlyJpeg);
        return;
      }
      loadDroppedImage(file, converter)
        .then((image) => {
          console.debug("[OBLIQUE DROP]", image.id, image.source, image.pose);
          addAdhocImage(image);
          setPendingDrop(image);
          setSeries(ADHOC_SERIES_ID);
          if (!isOnRef.current) toggle();
        })
        .catch((dropError: unknown) => {
          console.warn("[OBLIQUE DROP] no pose in the photo", dropError);
          void message.error(
            dropError instanceof DroppedImageError
              ? `${strings.dropNoPose}: ${dropError.message}`
              : strings.dropNoPose
          );
        });
    };
    target.addEventListener("dragover", onDragOver);
    target.addEventListener("drop", onDrop);
    return () => {
      target.removeEventListener("dragover", onDragOver);
      target.removeEventListener("drop", onDrop);
    };
  }, [libreMap, converter, toggle, addAdhocImage, setSeries]);

  // the dropped photo is flown into once the viewer has the camera
  useEffect(() => {
    if (!pendingDrop || !browsing || isBusy) return;
    setPendingDrop(null);
    void showDroppedImage(pendingDrop);
  }, [pendingDrop, browsing, isBusy, showDroppedImage]);

  // a step to one of the flight's images ends the dropped photo
  useEffect(() => {
    if (selectedImage) setDroppedImage(null);
  }, [selectedImage]);

  // into the ad hoc series: no flight image is selected, a flight's preview
  // closes; out of it: the dropped photo's preview closes
  useEffect(() => {
    if (isAdhoc) {
      setSelectedImage(null);
      if (previewVisibleRef.current && !droppedImageRef.current) {
        closePreview();
      }
    } else if (previewVisibleRef.current && droppedImageRef.current) {
      closePreview();
    }
    // only the switch itself counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdhoc]);

  // after a reload the ad hoc series is empty: back to the flight before it
  useEffect(() => {
    if (isAdhoc && !hasAdhoc && !pendingDrop) {
      setSeries(realSeriesIdRef.current ?? datasets[0].id);
    }
  }, [isAdhoc, hasAdhoc, pendingDrop, setSeries, datasets]);

  // the dropped photos' footprints, in yellow, while the ad hoc series runs
  const adhocFootprints = useMemo(
    () =>
      adhocEntries.flatMap(({ image, ring }) =>
        ring ? [{ key: image.src, ring }] : []
      ),
    [adhocEntries]
  );
  useAdhocFootprintLayers({
    map: libreMap,
    enabled: running && isAdhoc,
    footprints: adhocFootprints,
    locked: previewVisible || isBusy,
    fadeOut: dataset.animations.outlineFadeOut,
  });

  /** the ad hoc photo to open: the last one shown, else the newest */
  const openAdhocPreview = useCallback(() => {
    const entries = adhocEntriesRef.current;
    const entry =
      entries.find(({ image }) => image.src === lastAdhocSrcRef.current) ??
      entries[entries.length - 1];
    if (entry) void showDroppedImage(entry.image);
  }, [showDroppedImage]);

  // a double-click into a yellow footprint flies into its photo
  useEffect(() => {
    if (!libreMap || !browsing || !isAdhoc) return undefined;
    const onDblClick = (e: MapMouseEvent) => {
      if (previewVisibleRef.current || busyRef.current) return;
      const hit = [...adhocEntriesRef.current]
        .reverse()
        .find(
          ({ ring }) => ring && isPointInRing(e.lngLat.lng, e.lngLat.lat, ring)
        );
      if (!hit) return;
      e.preventDefault();
      // MapLibre stops any running ease once its handlers are through with
      // the event; the flight starts in the next frame or it ends at once
      requestAnimationFrame(() => void showDroppedImage(hit.image));
    };
    libreMap.on("dblclick", onDblClick);
    return () => {
      libreMap.off("dblclick", onDblClick);
    };
  }, [libreMap, browsing, isAdhoc, showDroppedImage]);

  const openPreview = useCallback(async () => {
    const record = selectedImageRef.current?.record;
    if (!record || busyRef.current || !libreMap) return;
    previewReturnFovRef.current = libreMap.getVerticalFieldOfView();
    // every flight's photo opens the same size, below the controls on top
    const fovDeg =
      fitPreviewFov(libreMap, dataset, record.cameraId) ?? undefined;
    await flyTo(
      record,
      dataset.animations.flyToExteriorOrientation,
      true,
      fovDeg
    );
    publish({ previewVisible: true });
  }, [libreMap, flyTo, dataset, publish]);

  // a double-click on the selected image's footprint flies into it, as the
  // row's plane does; anywhere else the map zooms as usual
  const footprintData = data?.footprintData ?? null;
  useEffect(() => {
    if (!libreMap || !browsing || !footprintData) return undefined;
    const onDblClick = (e: MapMouseEvent) => {
      if (previewVisibleRef.current || busyRef.current) return;
      const imageId = selectedImageRef.current?.record.id;
      if (!imageId) return;
      const ring = findMatchingFeature(footprintData.features, imageId)
        ?.geometry.coordinates[0];
      if (!ring || !isPointInRing(e.lngLat.lng, e.lngLat.lat, ring)) return;
      e.preventDefault();
      // started in the next frame, see the ad hoc double-click above
      requestAnimationFrame(() => void openPreview());
    };
    libreMap.on("dblclick", onDblClick);
    return () => {
      libreMap.off("dblclick", onDblClick);
    };
  }, [libreMap, browsing, footprintData, openPreview]);

  // Esc closes the preview and flies back, wherever the focus is; a field
  // keeps its own Esc, and a flight under way is not cut short
  useEffect(() => {
    if (!running || !previewVisible) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || busyRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          // a dialog opened from the preview, e.g. the feedback form, closes first
          target.closest('.ant-modal-root, [role="dialog"]'))
      ) {
        return;
      }
      e.preventDefault();
      closePreview();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [running, previewVisible, closePreview]);

  /**
   * With the preview up, a step within the flight keeps the fov, and with
   * it the photo's size; a step that turns the photo from landscape to
   * portrait or back fits it afresh, so it stays below the controls.
   */
  const turnedPhotoFov = useCallback(
    (from: ObliqueImageRecord, to: ObliqueImageRecord): number | undefined =>
      libreMap
        ? fovKeepingZoom(
            libreMap,
            libreMap.getVerticalFieldOfView(),
            { dataset, cameraId: from.cameraId },
            { dataset, cameraId: to.cameraId }
          )
        : undefined,
    [libreMap, dataset]
  );

  /** step to a neighbour: the image goes dark, the camera hops, the next fades in */
  const goToSibling = useCallback(
    async (direction: CardinalDirection) => {
      const current = selectedImageRef.current?.record;
      if (!current || !data || busyRef.current) return;
      const candidate = computeSiblingsByCardinal(current, data.imageRecords)[
        direction
      ];
      if (!candidate) return;
      lastMoveDirRef.current = direction;
      const withPreview = previewVisibleRef.current;
      // without the preview the hop ends at the user's own tilt and field
      // of view, over the new image
      const browsingLook =
        !withPreview && libreMap
          ? {
              pitch: libreMap.getPitch(),
              fovDeg: libreMap.getVerticalFieldOfView(),
            }
          : null;
      if (withPreview) setDimImage(true);
      setSelectedImage(recordAsSelection(candidate));
      await flyTo(
        candidate,
        dataset.animations.flyToNextImage,
        true,
        withPreview ? turnedPhotoFov(current, candidate) : undefined
      );
      if (withPreview) {
        setDimImage(false);
        if (!jpegPreviews) return;
        prefetchSiblingPreviewFor(
          candidate.id,
          direction,
          data.imageRecords,
          dataset.previewPath,
          previewQualityLevel
        );
      } else if (browsingLook) {
        await settleToBrowsing(
          browsingLook,
          findMatchingFeature(data.footprintData.features, candidate.id)
            ?.geometry.coordinates[0]
        );
      }
    },
    [
      data,
      dataset,
      libreMap,
      flyTo,
      settleToBrowsing,
      previewQualityLevel,
      jpegPreviews,
      turnedPhotoFov,
    ]
  );

  /**
   * Another flight chosen: the selection belonged to the old one. With the
   * preview up, it closes without the flight back (the view to return to
   * is kept), and once the new flight is loaded the camera flies into its
   * image nearest the old one, in the same sector, and the preview opens.
   */
  const pendingReopenRef = useRef<{
    staleData: typeof data;
    /** the photo's size on the screen goes along: the old flight and fov */
    fromDataset: typeof dataset;
    fromCameraId: string;
    fovDeg: number | null;
    sector: CardinalDirection;
    point: { x: number; y: number };
  } | null>(null);
  const shownDatasetRef = useRef(dataset);
  useEffect(() => {
    const fromDataset = shownDatasetRef.current;
    if (fromDataset.id === dataset.id) return;
    shownDatasetRef.current = dataset;
    const previous = selectedImageRef.current;
    pendingReopenRef.current =
      previewVisibleRef.current && previous
        ? {
            staleData: data,
            fromDataset,
            fromCameraId: previous.record.cameraId,
            fovDeg: libreMap?.getVerticalFieldOfView() ?? null,
            sector: previous.record.sector,
            point: { x: previous.imageCenter.x, y: previous.imageCenter.y },
          }
        : null;
    if (previewVisibleRef.current) {
      publish({ previewVisible: false });
      setDimImage(false);
    }
    setSelectedImage(null);
    setDroppedImage(null);
    // `data` and the map's fov are read for the moment of the switch only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, publish]);

  useEffect(() => {
    const pending = pendingReopenRef.current;
    if (!pending || !data || data === pending.staleData || !browsing) return;
    pendingReopenRef.current = null;
    const nearest = refreshSearch({
      direction: pending.sector,
      point: pending.point,
      immediate: true,
      computeOnly: true,
    })?.[0];
    if (!nearest) {
      leavePreviewPose();
      return;
    }
    setSelectedImage(nearest);
    // the new flight's photo comes up zoomed as the old one was
    const fovDeg =
      pending.fovDeg === null || !libreMap
        ? undefined
        : fovKeepingZoom(
            libreMap,
            pending.fovDeg,
            { dataset: pending.fromDataset, cameraId: pending.fromCameraId },
            { dataset, cameraId: nearest.record.cameraId }
          );
    void flyTo(
      nearest.record,
      dataset.animations.flyToNextImage,
      true,
      fovDeg
    ).then(() => publish({ previewVisible: true }));
  }, [
    data,
    browsing,
    refreshSearch,
    leavePreviewPose,
    flyTo,
    publish,
    dataset,
    libreMap,
  ]);
  useEffect(() => {
    if (!running) pendingReopenRef.current = null;
  }, [running]);

  // a run of key presses is one step, taken after the last of them
  const pendingMoveRef = useRef<CardinalDirection | null>(null);
  const moveTimerRef = useRef<number | undefined>(undefined);
  const requestSibling = useCallback(
    (direction: CardinalDirection) => {
      pendingMoveRef.current = direction;
      window.clearTimeout(moveTimerRef.current);
      moveTimerRef.current = window.setTimeout(() => {
        const next = pendingMoveRef.current;
        pendingMoveRef.current = null;
        if (next !== null) void goToSibling(next);
      }, SIBLING_MOVE_DEBOUNCE_MS);
    },
    [goToSibling]
  );
  useEffect(() => () => window.clearTimeout(moveTimerRef.current), []);

  const siblingCallbacks = useMemo(() => {
    const callbacks: Partial<Record<CardinalDirection, () => void>> = {};
    for (const direction of CARDINALS_CLOCKWISE) {
      if (siblings[direction]) {
        callbacks[direction] = () => requestSibling(direction);
      }
    }
    return callbacks;
  }, [siblings, requestSibling]);

  useObliqueDirectionKeybindings({
    enabled: browsing,
    activeDirection,
    siblingCallbacks,
  });

  /** the sector the camera looks into right now */
  const currentDirection = useCallback((): CardinalDirection => {
    if (activeDirection !== null) return activeDirection;
    const strip = nearestStripBearingDeg(
      libreMap?.getBearing() ?? 0,
      dataset.headingOffsetDeg
    );
    const headingRad = degToRad(strip) - degToRad(dataset.headingOffsetDeg);
    return (Math.round(zeroToTwoPi(headingRad) / (Math.PI / 2)) %
      4) as CardinalDirection;
  }, [activeDirection, libreMap, dataset.headingOffsetDeg]);

  /**
   * Turn to a sector: around the centre while browsing; while the preview
   * is up, to the nearest image of that sector, since the map under the
   * preview has to stay aligned with an image.
   */
  const turnToDirection = useCallback(
    async (direction: CardinalDirection) => {
      if (!libreMap || busyRef.current) return;
      if (previewVisibleRef.current) {
        // a dropped photo has no neighbours to turn to
        if (droppedImageRef.current) return;
        const nearest = refreshSearch({
          direction,
          immediate: true,
          computeOnly: true,
        })?.[0];
        if (
          !nearest ||
          nearest.record.id === selectedImageRef.current?.record.id
        ) {
          return;
        }
        lastMoveDirRef.current = direction;
        setDimImage(true);
        publish({ activeDirection: direction });
        const current = selectedImageRef.current?.record;
        setSelectedImage(nearest);
        await flyTo(
          nearest.record,
          dataset.animations.flyToRotatedImage,
          false,
          current ? turnedPhotoFov(current, nearest.record) : undefined
        );
        setDimImage(false);
        return;
      }
      const bearing = radToDeg(
        zeroToTwoPi(
          getHeadingFromCardinalDirection(direction) +
            degToRad(dataset.headingOffsetDeg)
        )
      );
      setBusy(true);
      publish({ activeDirection: direction });
      try {
        await turnTo(libreMap, bearing, dataset.animations.rotateCamera).done;
      } finally {
        setBusy(false);
      }
      refreshSearch({ immediate: true });
    },
    [libreMap, dataset, setBusy, publish, refreshSearch, flyTo, turnedPhotoFov]
  );

  // the ribbon's commands
  const handledRequestRef = useRef(0);
  useEffect(() => {
    if (!request || request.seq === handledRequestRef.current) return;
    handledRequestRef.current = request.seq;
    clearRequest(request.seq);
    if (!browsing) return;
    switch (request.type) {
      case "rotate":
        void turnToDirection(
          rotateCardinal(currentDirection(), request.clockwise)
        );
        break;
      case "rotateTo":
        void turnToDirection(request.direction);
        break;
      case "sibling":
        requestSibling(request.direction);
        break;
      case "flyToImage":
        if (previewVisibleRef.current) {
          closePreview();
        } else if (isAdhocRef.current) {
          openAdhocPreview();
        } else {
          void openPreview();
        }
        break;
      case "closePreview":
        closePreview();
        break;
      default:
        break;
    }
  }, [
    request,
    browsing,
    clearRequest,
    turnToDirection,
    currentDirection,
    requestSibling,
    closePreview,
    openPreview,
    openAdhocPreview,
  ]);

  const selectedRecord = selectedImage?.record ?? null;
  const rollDeg = useMemo(
    () => (selectedRecord ? poseOf(selectedRecord, dataset).rollDeg : 0),
    [selectedRecord, dataset]
  );

  // without a map yet only the button shows, disabled
  return (
    <>
      {running && previewVisible && droppedImage && (
        <ObliqueOverlay map={libreMap} boxRef={droppedBoxRef}>
          <ObliqueImagePreview
            key={droppedImage.src}
            map={libreMap}
            previewPath=""
            jpegPreviews={false}
            imageSrc={droppedImage.src}
            scaleFactor={droppedImage.scaleFactor}
            imageId={droppedImage.id}
            qualityLevel={previewQualityLevel}
            dimImage={dimImage}
            // the camera rolls with the photo, so it sits square
            rollDeg={0}
            interiorOrientationOffsets={droppedImage.offsets}
            style={dataset.imagePreviewStyle}
            backdropLook={backdropLook}
            downloadUrl={null}
            downloadAvailable={false}
            onClose={closePreview}
            opacityControl
          />
        </ObliqueOverlay>
      )}
      {running && previewVisible && !droppedImage && selectedRecord && (
        <ObliqueOverlay map={libreMap}>
          <ObliqueImagePreview
            key={selectedRecord.id}
            map={libreMap}
            previewPath={dataset.previewPath}
            avifPyramidPath={dataset.avifPyramidPath}
            jpegPreviews={jpegPreviews}
            camera={dataset.cameras?.[selectedRecord.cameraId]}
            scaleFactor={dataset.previewScaleFactor}
            imageId={selectedRecord.id}
            qualityLevel={previewQualityLevel}
            dimImage={dimImage}
            rollDeg={rollDeg}
            interiorOrientationOffsets={
              dataset.interiorOrientationOffsets[selectedRecord.cameraId]
            }
            style={dataset.imagePreviewStyle}
            backdropLook={backdropLook}
            downloadUrl={downloadUrl}
            downloadAvailable={downloadAvailable}
            onClose={closePreview}
          />
        </ObliqueOverlay>
      )}
      {showHeaderControl && (
        <AppHeaderControl order={headerControlOrder}>
          <Tooltip title={isOn ? strings.controlOff : strings.controlOn}>
            <Button
              type={isOn ? "primary" : "default"}
              onClick={toggle}
              disabled={!libreMap}
              className="select-none"
              data-test-id="oblique-viewer-header-control"
            >
              <FontAwesomeIcon icon={faPlane} rotation={270} />
              <FontAwesomeIcon icon={faImages} />
            </Button>
          </Tooltip>
        </AppHeaderControl>
      )}
      {showControl && (
        <Control position={controlPosition} order={controlOrder}>
          <Tooltip
            title={isOn ? strings.controlOff : strings.controlOn}
            placement="right"
          >
            <ControlButtonStyler
              onClick={toggle}
              disabled={!libreMap}
              dataTestId="oblique-viewer-control"
            >
              <FontAwesomeIcon
                icon={faImages}
                style={{ color: isOn && panelOpen ? ON_COLOR : OFF_COLOR }}
              />
            </ControlButtonStyler>
          </Tooltip>
        </Control>
      )}
    </>
  );
};
