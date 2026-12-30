import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faExpand,
  faRotateLeft,
  faRotateRight,
} from "@fortawesome/free-solid-svg-icons";
import { LngLatBounds } from "maplibre-gl";
import { Alert, Button, Modal, Pagination, Spin } from "antd";
import { useGazData } from "@carma-appframeworks/portals";
import {
  LandParcelSearch,
  type GroupedOptions,
  type LandParcelDataStructure,
} from "@carma-mapping/fuzzy-search";
import {
  DEFAULT_MAPLIBRE_TILESIZE,
  getPixelResolutionFromZoomAtLatitudeRad,
} from "@carma-geo/proj";
import { degToRad, type Degrees } from "@carma-units";
import type { LngLatBounds as ParcelBounds } from "@carma-mapping/utils";
import { useAddonState } from "../../lib/AddonStateContext";
import type { AddonComponentProps } from "../../lib/registry";
import { stageHostOf } from "../comparing/stage/stage-host";
import { AreaSelector } from "./AreaSelector";
import type { PickStep } from "./control-points";
import {
  fullRect,
  isFullRect,
  turnRect,
  type CropRect,
  type Size,
} from "./crop-rect";
import { georefOf, isJpeg, type PlanGeoref } from "./jpeg-georef";
import { loadPlanImage, type PlanImage } from "./load-plan-image";
import { findParcel, parcelsOfFileName } from "./parcels";
import { metersPerScannedPixel, toUtm, type PlanPlacement } from "./placement";
import {
  cropToCanvas,
  DEFAULT_PLAN_OPACITY,
  showPlan,
  type PlacedPlan,
  type PlanFit,
  type PlanOverlay,
  type PlanPart,
} from "./plan-overlay";
import { ScaleInput } from "./ScaleInput";
import { zoomToPlan } from "./site-plan-info";

export type SitePlanGeorefConfig = Record<string, never>;

/** the part of a dropped scan that is to be georeferenced */
export type SitePlanSelection = {
  file: File;
  /** page of a multi-page TIFF, counted from 0 */
  page: number;
  /**
   * the part shown on the map, the marked one or the whole page, in pixels of
   * the original image; the file itself is never cropped
   */
  rect: CropRect;
  /** where that part lies, as the user has left it */
  placement: PlanPlacement;
  /** resolution of the scan, when the file says it */
  dpi?: number;
  /** 0 to 1 */
  opacity: number;
  /** control points are being picked, switched in the row; ends the lock */
  isPicking?: boolean;
  /** kept from being moved, switched in the panel; ends the picking */
  isLocked?: boolean;
  /** the parcel map is still being added; the row waits, to end up above it */
  isAlkisPending?: boolean;
  /** the parcel map could not be added */
  isAlkisMissing?: boolean;
  /** shown in the host's info box */
  isSelected?: boolean;
  /** the whole scan for the host's info box, valid while the plan is on the map */
  imageSrc: string;
  /** of the whole scan, in pixels */
  imageSize: Size;
  /** set when only a part of the scan was marked, G switches to the whole of it */
  markedRect?: CropRect;
  /** the copy that knows its place could not be written */
  isSaveFailed?: boolean;
  /** what the next click is for while `isPicking` */
  pickStep?: PickStep;
  /** the last control point lay too close to another one */
  isPointRejected?: boolean;
  fit?: PlanFit;
};

/** catalog ids of the ALKIS parcel maps; the first is the one added */
const ALKIS_LAYER_IDS = [
  "wuppKarten:expsw_str_hnr",
  "wuppKarten:expg_str_hnr",
  "wuppKarten:expsw_variable",
  "wuppKarten:expsw",
  "wuppKarten:expg",
];

/** close enough for a small parcel, with its neighbours still in view */
const PARCEL_MAX_ZOOM = 19;
const VIEW_PADDING_PX = 80;
/** what site plans are usually printed in; set in the dialog */
const DEFAULT_PLAN_SCALE = 500;

/** switches between the marked part and the whole scan */
const WHOLE_PLAN_KEY = "g";

/** for a scan without a resolution: as large as fits into the view */
const metersPerPixelToFit = (
  plan: Size,
  { clientWidth, clientHeight }: HTMLElement,
  latitude: number,
  zoom: number
): number =>
  Math.min(
    Math.max(clientWidth - 2 * VIEW_PADDING_PX, 1) / plan.width,
    Math.max(clientHeight - 2 * VIEW_PADDING_PX, 1) / plan.height
  ) *
  getPixelResolutionFromZoomAtLatitudeRad(zoom, degToRad(latitude as Degrees), {
    tileSize: DEFAULT_MAPLIBRE_TILESIZE,
  });

/** a cutting mat, for the plan to lie on */
const STAGE_STYLE: CSSProperties = {
  backgroundColor: "#2f3b46",
  backgroundImage:
    "linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)",
  backgroundSize: "24px 24px",
};

const Setting = ({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children?: ReactNode;
}) => (
  <section role="group" aria-label={title}>
    <h3 className="m-0 text-base font-semibold text-gray-900">{title}</h3>
    <p role="status" className="mb-2 mt-0.5 text-sm text-gray-600">
      {hint}
    </p>
    {children}
  </section>
);

/** over the map while a scan is dragged across it */
const DropHint = () => (
  <div className="pointer-events-none absolute inset-0 z-[1000] flex items-center justify-center border-4 border-solid border-[#1677ff] bg-[#1677ff]/20">
    <div className="rounded-lg bg-white px-8 py-5 text-center shadow-xl">
      <div className="text-lg font-semibold text-gray-900">
        Lageplan hier ablegen
      </div>
      <div className="text-sm text-gray-600">Bild oder TIFF</div>
    </div>
  </div>
);

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || !!target.closest("input, textarea, select"));

const imageOfDrop = (event: DragEvent): File | undefined =>
  Array.from(event.dataTransfer?.files ?? []).find((file) =>
    file.type.startsWith("image/")
  );

/** the place an earlier save has written into the file */
const storedGeoref = async (file: File): Promise<PlanGeoref | undefined> => {
  if (!isJpeg(file)) {
    return undefined;
  }
  try {
    return georefOf(new Uint8Array(await file.arrayBuffer()));
  } catch {
    // opening the image fails as well then, and the dialog says so
    return undefined;
  }
};

type PlanSource = {
  file: File;
  page: number;
  /** puts the plan on the map without the dialog */
  georef?: PlanGeoref;
};

/**
 * First steps of georeferencing a scanned site plan: an image dropped on the
 * map opens a dialog to mark the part that holds the map and to say which parcel
 * the map is to show, by default the one in the file name. That part is then
 * laid over the parcel, to be moved, scaled and rotated there, by hand or with
 * control points. A plan saved with its place goes back there without the dialog.
 * The scans name the owners, so the image never leaves the
 * browser.
 */
export const SitePlanGeoref = ({
  carma,
  libreMap,
}: AddonComponentProps<"sitePlanGeoref">) => {
  const [selection, setSelection] = useAddonState("sitePlanGeoref");
  const [source, setSource] = useState<PlanSource | null>(null);
  const [image, setImage] = useState<PlanImage | null>(null);
  const [rect, setRect] = useState<CropRect | null>(null);
  const [placedPlan, setPlacedPlan] = useState<
    (PlacedPlan & { whole: PlanPart | null }) | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState(0);
  const [scale, setScale] = useState(DEFAULT_PLAN_SCALE);
  const [isDraggedOver, setIsDraggedOver] = useState(false);
  const [isWhole, setIsWhole] = useState(false);
  const [overlay, setOverlay] = useState<PlanOverlay | null>(null);
  // outlives `image`: a pager unmounted while the next page loads drops the
  // keyboard focus, and Esc no longer reaches the dialog
  const [pageCount, setPageCount] = useState(1);
  const { landParcelData, landParcelLoading } = useGazData();
  const parcelIndex = landParcelData as LandParcelDataStructure | undefined;
  // undefined until the user changes what the file name gave
  const [typedParcel, setTypedParcel] = useState<string | undefined>();

  const namedParcels = source
    ? parcelsOfFileName(source.file.name, parcelIndex)
    : [];
  const namedOptions = namedParcels.flatMap(
    (text) => findParcel(text, parcelIndex) ?? []
  );
  const parcelText =
    typedParcel ?? namedOptions[0]?.value ?? namedParcels[0] ?? "";
  const parcel = findParcel(parcelText, parcelIndex);

  /** puts the file name's parcels on top until the user searches for another */
  const withNamedParcels = (groups: GroupedOptions[]): GroupedOptions[] => {
    const named = new Set(namedOptions.map(({ value }) => value));
    if (named.size === 0 || (parcelText !== "" && !named.has(parcelText))) {
      return groups;
    }
    return [
      { label: <span>Aus dem Dateinamen</span>, options: namedOptions },
      ...groups
        .map((group) => ({
          ...group,
          options: group.options?.filter(({ value }) => !named.has(value)),
        }))
        .filter(({ options }) => options?.length),
    ];
  };

  useEffect(() => {
    if (!libreMap) {
      return undefined;
    }
    const target = stageHostOf(libreMap);
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        // the files themselves can only be read once they are dropped
        setIsDraggedOver(
          Array.from(event.dataTransfer.items).some(({ type }) =>
            type.startsWith("image/")
          )
        );
      }
    };
    const onDragLeave = (event: DragEvent) => {
      if (!target.contains(event.relatedTarget as Node | null)) {
        setIsDraggedOver(false);
      }
    };
    const onDrop = (event: DragEvent) => {
      setIsDraggedOver(false);
      const file = imageOfDrop(event);
      if (file) {
        event.preventDefault();
        setPageCount(1);
        setTypedParcel(undefined);
        setTurns(0);
        setScale(DEFAULT_PLAN_SCALE);
        void storedGeoref(file).then((georef) =>
          setSource({ file, page: 0, georef })
        );
      }
    };
    target.addEventListener("dragover", onDragOver);
    target.addEventListener("dragleave", onDragLeave);
    target.addEventListener("drop", onDrop);
    return () => {
      target.removeEventListener("dragover", onDragOver);
      target.removeEventListener("dragleave", onDragLeave);
      target.removeEventListener("drop", onDrop);
    };
  }, [libreMap]);

  useEffect(() => {
    setError(null);
    if (!source) {
      return undefined;
    }
    let cancelled = false;
    let src: string | null = null;
    loadPlanImage(source.file, source.page)
      .then((loaded) => {
        if (cancelled) {
          URL.revokeObjectURL(loaded.src);
          return;
        }
        src = loaded.src;
        const { georef, ...unplaced } = source;
        if (georef) {
          const isPlaced =
            georef.image.width === loaded.width &&
            georef.image.height === loaded.height &&
            place(loaded, georef.rect, georef.placement, true);
          setSource(isPlaced ? null : unplaced);
          return;
        }
        setImage(loaded);
        setPageCount(loaded.pageCount);
        setRect(fullRect(loaded));
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        console.error("[SITE PLAN] the image could not be opened", error);
        setError("Das Bild lässt sich nicht öffnen");
        if (source.georef) {
          // the dialog opens and tries again, to show the error
          setSource({ file: source.file, page: source.page });
        }
      });
    return () => {
      cancelled = true;
      setImage(null);
      setRect(null);
      if (src) {
        URL.revokeObjectURL(src);
      }
    };
    // `place` is new in every render, the image is loaded once per source
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  useEffect(() => {
    if (!libreMap || !placedPlan) {
      return undefined;
    }
    const patch = (change: Partial<SitePlanSelection>) =>
      setSelection((previous) =>
        previous ? { ...previous, ...change } : null
      );
    const shown = showPlan(libreMap, placedPlan, {
      onChange: (placement, rect, fit) => patch({ placement, rect, fit }),
      onSelect: () => patch({ isSelected: true }),
    });
    setOverlay(shown);
    return () => {
      setOverlay(null);
      shown.remove();
    };
  }, [libreMap, placedPlan, setSelection]);

  const isDialogOpen = source !== null && !source.georef;
  useEffect(() => {
    const whole = placedPlan?.whole;
    if (!overlay || !whole || isDialogOpen) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== WHOLE_PLAN_KEY ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        isTypingTarget(event.target)
      ) {
        return;
      }
      overlay.showPart(isWhole ? placedPlan.part : whole);
      setIsWhole(!isWhole);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [overlay, placedPlan, isWhole, isDialogOpen]);

  const opacity = selection?.opacity;
  useEffect(() => {
    if (opacity !== undefined) {
      overlay?.setOpacity(opacity);
    }
  }, [overlay, opacity]);

  // changed in the panel
  const placement = selection?.placement;
  useEffect(() => {
    if (placement) {
      overlay?.setPlacement(placement);
    }
  }, [overlay, placement]);

  const isLocked = Boolean(selection?.isLocked);
  useEffect(() => overlay?.setLocked(isLocked), [overlay, isLocked]);

  const isSelected = Boolean(selection?.isSelected);
  useEffect(() => overlay?.setSelected(isSelected), [overlay, isSelected]);

  // removed with the ✕ in the layer bar
  const hasPlan = Boolean(selection);
  useEffect(() => {
    if (!hasPlan) {
      setPlacedPlan(null);
    }
  }, [hasPlan]);

  const imageSrc = selection?.imageSrc;
  useEffect(() => {
    if (!imageSrc) {
      return undefined;
    }
    return () => URL.revokeObjectURL(imageSrc);
  }, [imageSrc]);

  // the plan leaves the map with this component, and its row has to follow
  useEffect(() => () => setSelection(null), [setSelection]);

  const isPicking = selection?.isPicking;
  useEffect(() => {
    if (!overlay || !isPicking) {
      return undefined;
    }
    return overlay.pickControlPoints((pickStep, isPointRejected) =>
      setSelection((previous) =>
        previous
          ? { ...previous, pickStep, isPointRejected, isSelected: true }
          : null
      )
    );
    // the points are counted from the middle of the part shown
  }, [overlay, isPicking, isWhole, setSelection]);

  /** false when it could not be loaded */
  const showAlkis = async (): Promise<boolean> => {
    const present = ALKIS_LAYER_IDS.filter((id) =>
      carma.mapping2D.hasLayer(id)
    );
    if (present.length > 0) {
      if (!present.some((id) => carma.mapping2D.getLayerVisibility(id))) {
        carma.mapping2D.setLayerVisibility(present[0], true);
      }
      return true;
    }
    const added = await carma.mapping2D
      .addLayer(ALKIS_LAYER_IDS[0])
      .catch(() => false);
    return Boolean(added) || carma.mapping2D.hasLayer(ALKIS_LAYER_IDS[0]);
  };

  /** puts the plan on the map; false when that fails */
  const place = (
    image: PlanImage,
    rect: CropRect,
    placement: PlanPlacement,
    withAlkis: boolean
  ): boolean => {
    if (!source || !libreMap) {
      return false;
    }
    try {
      setPlacedPlan({
        part: { canvas: cropToCanvas(image.element, rect), rect },
        whole: isFullRect(rect, image)
          ? null
          : {
              canvas: cropToCanvas(image.element, fullRect(image)),
              rect: fullRect(image),
            },
        placement,
      });
    } catch (error) {
      console.error("[SITE PLAN] the plan could not be placed", error);
      setError("Der Plan lässt sich nicht auf die Karte legen");
      return false;
    }
    setIsWhole(false);
    setSelection({
      file: source.file,
      page: source.page,
      rect,
      placement,
      dpi: image.dpi,
      opacity: DEFAULT_PLAN_OPACITY,
      isAlkisPending: withAlkis,
      isSelected: true,
      imageSrc: URL.createObjectURL(image.blob),
      imageSize: { width: image.width, height: image.height },
      markedRect: isFullRect(rect, image) ? undefined : rect,
    });
    if (withAlkis) {
      void showAlkis()
        .catch(() => false)
        .then((isShown) =>
          setSelection((previous) =>
            previous
              ? {
                  ...previous,
                  isAlkisPending: false,
                  isAlkisMissing: !isShown,
                }
              : null
          )
        );
    }
    // the whole plan rather than the parcel, so that every handle is in reach
    zoomToPlan(libreMap, { placement, rect });
    return true;
  };

  const accept = () => {
    if (!source || !image || !rect || !libreMap) {
      return;
    }
    const bounds = parcel?.parcelData?.bounds as ParcelBounds | undefined;
    const parcelZoom =
      bounds &&
      libreMap.cameraForBounds(bounds, {
        padding: VIEW_PADDING_PX,
        maxZoom: PARCEL_MAX_ZOOM,
      })?.zoom;
    const center = bounds
      ? LngLatBounds.convert(bounds).getCenter()
      : libreMap.getCenter();
    const placement: PlanPlacement = {
      center: toUtm(center),
      metersPerPixel: image.dpi
        ? metersPerScannedPixel(image.dpi, scale)
        : metersPerPixelToFit(
            turnRect(rect, image, turns),
            libreMap.getCanvas(),
            center.lat,
            parcelZoom ?? libreMap.getZoom()
          ),
      // -90 rather than 270, the panel counts from -180 to 180
      rotation: turns === 3 ? -90 : turns * 90,
    };
    if (place(image, rect, placement, Boolean(bounds))) {
      setSource(null);
    }
  };

  const canPlace =
    Boolean(rect && image) && !(parcelText !== "" && landParcelLoading);

  return (
    <>
      {isDraggedOver &&
        libreMap &&
        createPortal(<DropHint />, stageHostOf(libreMap))}
      <Modal
        open={isDialogOpen}
        title={
          <div className="flex min-w-0 items-baseline gap-3 pr-8">
            <span className="shrink-0">Lageplan auf die Karte legen</span>
            <span
              className="truncate text-sm font-normal text-gray-500"
              title={source?.file.name}
            >
              {source?.file.name}
            </span>
          </div>
        }
        footer={null}
        onCancel={() => setSource(null)}
        // a drag that ends beside the dialog must not throw the selection away
        maskClosable={false}
        centered
        // the land parcel search remembers whether it started with a value
        destroyOnClose
        width="96vw"
        styles={{
          content: { padding: 0, overflow: "hidden" },
          header: { margin: 0, padding: "14px 20px" },
        }}
      >
        <div className="flex max-h-[86vh] flex-col overflow-y-auto md:h-[86vh] md:flex-row md:overflow-hidden">
          <div
            className="flex h-[50vh] shrink-0 flex-col gap-3 p-6 md:h-auto md:min-w-0 md:flex-1"
            style={STAGE_STYLE}
          >
            <div
              className="flex min-h-0 flex-1 items-center justify-center"
              style={{ containerType: "size" }}
            >
              {image && rect ? (
                <AreaSelector
                  image={image}
                  turns={turns}
                  rect={rect}
                  metersPerPixel={
                    image.dpi && metersPerScannedPixel(image.dpi, scale)
                  }
                  onChange={setRect}
                />
              ) : (
                !error && <Spin size="large" />
              )}
            </div>
            {source && pageCount > 1 && (
              <Pagination
                className="self-center rounded bg-white px-2 py-1"
                size="small"
                pageSize={1}
                showSizeChanger={false}
                total={pageCount}
                current={source.page + 1}
                onChange={(page) => setSource({ ...source, page: page - 1 })}
              />
            )}
          </div>

          <div className="flex shrink-0 flex-col md:w-[420px]">
            <div className="flex flex-1 flex-col gap-6 p-6 md:min-h-0 md:overflow-y-auto">
              <Setting
                title="Kartenausschnitt"
                hint={
                  image && rect && !isFullRect(rect, image)
                    ? "Passt es nicht, ziehen Sie einfach ein neues Rechteck. Kleine Korrekturen gehen an den Ecken und Kanten."
                    : "Ziehen Sie auf dem Plan ein Rechteck um die Karte, von einer Ecke zur anderen."
                }
              >
                <Button
                  icon={<FontAwesomeIcon icon={faExpand} />}
                  disabled={!image || !rect || isFullRect(rect, image)}
                  onClick={() => image && setRect(fullRect(image))}
                >
                  Ganzer Plan
                </Button>
              </Setting>
              <Setting
                title="Ausrichtung"
                hint="Drehen Sie den Plan, bis Norden ungefähr oben liegt."
              >
                <div className="flex gap-2">
                  <Button
                    icon={<FontAwesomeIcon icon={faRotateLeft} />}
                    onClick={() => setTurns((turns + 3) % 4)}
                  >
                    Nach links
                  </Button>
                  <Button
                    icon={<FontAwesomeIcon icon={faRotateRight} />}
                    onClick={() => setTurns((turns + 1) % 4)}
                  >
                    Nach rechts
                  </Button>
                </div>
              </Setting>
              <Setting
                title="Maßstab"
                hint={
                  image && !image.dpi
                    ? "Der Scan nennt keine Auflösung. Der Plan wird so groß, wie er in die Karte passt."
                    : "Er steht meist im Schriftfeld des Plans."
                }
              >
                {(!image || image.dpi) && (
                  <ScaleInput value={scale} onChange={setScale} />
                )}
              </Setting>
              <Setting
                title="Flurstück"
                hint={
                  parcelText === ""
                    ? "Ohne Flurstück kommt der Plan in die Kartenmitte."
                    : parcelIndex && !parcel
                    ? "Kein bekanntes Flurstück, der Plan kommt in die Kartenmitte."
                    : "Hier kommt der Plan auf die Karte."
                }
              >
                <LandParcelSearch
                  pixelwidth="100%"
                  defaultValue={parcelText}
                  value={parcelText}
                  onValueChange={setTypedParcel}
                  transformOptions={withNamedParcels}
                  // the hint above the input says it
                  onNotFound={() => undefined}
                  showDropdownBelow
                />
              </Setting>
            </div>
            <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-0 border-t border-solid border-gray-200 bg-white p-4">
              {error && (
                <Alert
                  className="w-full"
                  type="error"
                  showIcon
                  message={error}
                />
              )}
              <Button onClick={() => setSource(null)}>Abbrechen</Button>
              <Button type="primary" disabled={!canPlace} onClick={accept}>
                Auf die Karte legen
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
};
