import { useEffect, useState } from "react";
import { LngLatBounds } from "maplibre-gl";
import { message, Modal, Pagination, Spin } from "antd";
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
import { fullRect, isFullRect, type CropRect, type Size } from "./crop-rect";
import { loadPlanImage, type PlanImage } from "./load-plan-image";
import { findParcel, parcelsOfFileName } from "./parcels";
import { metersPerScannedPixel, toUtm, type PlanPlacement } from "./placement";
import {
  cropToCanvas,
  DEFAULT_PLAN_OPACITY,
  mapCorners,
  showPlan,
  type PlacedPlan,
  type PlanOverlay,
  type PlanPart,
} from "./plan-overlay";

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
/** room for the header, the layer bar and the rotate handle above the plan */
const PLAN_VIEW_PADDING = { top: 170, right: 80, bottom: 80, left: 80 };
/** what site plans are usually printed in; the user scales from there */
const DEFAULT_PLAN_SCALE = 500;

/** switches between the marked part and the whole scan */
const WHOLE_PLAN_KEY = "g";
const PICK_MESSAGE_KEY = "site-plan-control-points";
const PICK_HINTS: Record<PickStep, string> = {
  plan: "Passpunkt auf dem Plan anklicken, etwa einen Grenzstein. Er springt zur nächsten Linienkreuzung oder Ecke (Alt: frei setzen)",
  resize:
    "Mausrad über dem Plan ändert die Größe um den Passpunkt (Strg: fein, Umschalt: grob). Für den nächsten Passpunkt auf den Plan klicken",
  ground:
    "Jetzt denselben Punkt in der Karte anklicken. Er springt zur nächsten Flurstücks- oder Gebäudeecke (Alt: frei setzen, Esc: verwerfen)",
};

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

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || !!target.closest("input, textarea, select"));

const imageOfDrop = (event: DragEvent): File | undefined =>
  Array.from(event.dataTransfer?.files ?? []).find((file) =>
    file.type.startsWith("image/")
  );

/**
 * First steps of georeferencing a scanned site plan: an image dropped on the
 * map opens a dialog to mark the part that holds the map and to say which parcel
 * the map is to show, by default the one in the file name. That part is then
 * laid over the parcel, to be moved, scaled and rotated there, by hand or with
 * control points. The scans name the owners, so the image never leaves the
 * browser.
 */
export const SitePlanGeoref = ({
  carma,
  libreMap,
}: AddonComponentProps<"sitePlanGeoref">) => {
  const [selection, setSelection] = useAddonState("sitePlanGeoref");
  const [source, setSource] = useState<{ file: File; page: number } | null>(
    null
  );
  const [image, setImage] = useState<PlanImage | null>(null);
  const [rect, setRect] = useState<CropRect | null>(null);
  const [placedPlan, setPlacedPlan] = useState<
    (PlacedPlan & { whole: PlanPart | null }) | null
  >(null);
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
      }
    };
    const onDrop = (event: DragEvent) => {
      const file = imageOfDrop(event);
      if (file) {
        event.preventDefault();
        setPageCount(1);
        setTypedParcel(undefined);
        setSource({ file, page: 0 });
      }
    };
    target.addEventListener("dragover", onDragOver);
    target.addEventListener("drop", onDrop);
    return () => {
      target.removeEventListener("dragover", onDragOver);
      target.removeEventListener("drop", onDrop);
    };
  }, [libreMap]);

  useEffect(() => {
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
        setImage(loaded);
        setPageCount(loaded.pageCount);
        setRect(fullRect(loaded));
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        console.error("[SITE PLAN] the image could not be opened", error);
        void message.error("Das Bild lässt sich nicht öffnen");
        setSource(null);
      });
    return () => {
      cancelled = true;
      setImage(null);
      setRect(null);
      if (src) {
        URL.revokeObjectURL(src);
      }
    };
  }, [source]);

  useEffect(() => {
    if (!libreMap || !placedPlan) {
      return undefined;
    }
    const shown = showPlan(libreMap, placedPlan, (placement, rect) =>
      setSelection((previous) =>
        previous ? { ...previous, placement, rect } : null
      )
    );
    setOverlay(shown);
    return () => {
      setOverlay(null);
      shown.remove();
    };
  }, [libreMap, placedPlan, setSelection]);

  const isDialogOpen = source !== null;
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

  // removed with the ✕ in the layer bar
  const hasPlan = Boolean(selection);
  useEffect(() => {
    if (!hasPlan) {
      setPlacedPlan(null);
    }
  }, [hasPlan]);

  // the plan leaves the map with this component, and its row has to follow
  useEffect(() => () => setSelection(null), [setSelection]);

  const isPicking = selection?.isPicking;
  useEffect(() => {
    if (!overlay || !isPicking) {
      return undefined;
    }
    const stop = overlay.pickControlPoints((step) => {
      void message.open({
        key: PICK_MESSAGE_KEY,
        type: "info",
        content: PICK_HINTS[step],
        duration: 0,
      });
    });
    return () => {
      stop();
      message.destroy(PICK_MESSAGE_KEY);
    };
    // the points are counted from the middle of the part shown
  }, [overlay, isPicking, isWhole]);

  const showAlkis = async () => {
    const present = ALKIS_LAYER_IDS.filter((id) =>
      carma.mapping2D.hasLayer(id)
    );
    if (present.length > 0) {
      if (!present.some((id) => carma.mapping2D.getLayerVisibility(id))) {
        carma.mapping2D.setLayerVisibility(present[0], true);
      }
      return;
    }
    const added = await carma.mapping2D
      .addLayer(ALKIS_LAYER_IDS[0])
      .catch(() => false);
    if (!added && !carma.mapping2D.hasLayer(ALKIS_LAYER_IDS[0])) {
      void message.error("Die ALKIS-Karte konnte nicht geladen werden");
    }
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
        ? metersPerScannedPixel(image.dpi, DEFAULT_PLAN_SCALE)
        : metersPerPixelToFit(
            rect,
            libreMap.getCanvas(),
            center.lat,
            parcelZoom ?? libreMap.getZoom()
          ),
      rotation: 0,
    };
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
      void message.error("Der Plan lässt sich nicht auf die Karte legen");
      return;
    }
    setIsWhole(false);
    setSelection({
      ...source,
      rect,
      placement,
      dpi: image.dpi,
      opacity: DEFAULT_PLAN_OPACITY,
      isAlkisPending: Boolean(bounds),
    });
    void message.success("Der Plan liegt auf der Karte");
    if (bounds) {
      void showAlkis().finally(() =>
        setSelection((previous) =>
          previous ? { ...previous, isAlkisPending: false } : null
        )
      );
    }
    // the whole plan rather than the parcel, so that every handle is in reach
    const planBounds = new LngLatBounds();
    mapCorners(placement, rect).forEach((corner) => planBounds.extend(corner));
    libreMap.fitBounds(planBounds, { padding: PLAN_VIEW_PADDING });
    setSource(null);
  };

  return (
    <Modal
      open={source !== null}
      title="Kartenausschnitt wählen"
      okText="Übernehmen"
      cancelText="Abbrechen"
      okButtonProps={{
        disabled: !rect || (parcelText !== "" && landParcelLoading),
      }}
      onOk={accept}
      onCancel={() => setSource(null)}
      // a drag that ends beside the dialog must not throw the selection away
      maskClosable={false}
      centered
      // the land parcel search remembers whether it started with a value
      destroyOnClose
      width="90vw"
    >
      <div
        role="group"
        aria-labelledby="site-plan-parcel"
        className="mb-3 flex flex-wrap items-center gap-2 text-sm"
      >
        <span id="site-plan-parcel">Flurstück</span>
        <LandParcelSearch
          defaultValue={parcelText}
          value={parcelText}
          onValueChange={setTypedParcel}
          transformOptions={withNamedParcels}
          // the hint beside the input says it
          onNotFound={() => undefined}
          showDropdownBelow
        />
        {parcelIndex && parcelText !== "" && !parcel && (
          <span role="status" className="text-gray-500">
            Kein bekanntes Flurstück, der Plan kommt in die Kartenmitte
          </span>
        )}
      </div>
      <p className="text-sm text-gray-700">
        Ziehen Sie ein Rechteck um den Teil des Plans, der die Karte zeigt.
      </p>
      <div className="flex min-h-[200px] items-center justify-center p-2">
        {image && rect ? (
          <AreaSelector image={image} rect={rect} onChange={setRect} />
        ) : (
          <Spin />
        )}
      </div>
      {source && pageCount > 1 && (
        <Pagination
          align="center"
          size="small"
          pageSize={1}
          showSizeChanger={false}
          total={pageCount}
          current={source.page + 1}
          onChange={(page) => setSource({ ...source, page: page - 1 })}
        />
      )}
    </Modal>
  );
};
