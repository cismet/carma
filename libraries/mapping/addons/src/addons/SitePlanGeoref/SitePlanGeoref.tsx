import { useEffect, useState } from "react";
import { message, Modal, Pagination, Spin } from "antd";
import { useGazData } from "@carma-appframeworks/portals";
import {
  LandParcelSearch,
  type GroupedOptions,
  type LandParcelDataStructure,
} from "@carma-mapping/fuzzy-search";
import type { LngLatBounds } from "@carma-mapping/utils";
import { useAddonState } from "../../lib/AddonStateContext";
import type { AddonComponentProps } from "../../lib/registry";
import { stageHostOf } from "../comparing/stage/stage-host";
import { AreaSelector } from "./AreaSelector";
import { fullRect, type CropRect } from "./crop-rect";
import { loadPlanImage, type PlanImage } from "./load-plan-image";
import { findParcel, parcelsOfFileName } from "./parcels";

export type SitePlanGeorefConfig = Record<string, never>;

/** the part of a dropped scan that is to be georeferenced */
export type SitePlanSelection = {
  file: File;
  /** page of a multi-page TIFF, counted from 0 */
  page: number;
  /** in pixels of the original image; the file itself is never cropped */
  rect: CropRect;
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
const PARCEL_PADDING_PX = 80;

const imageOfDrop = (event: DragEvent): File | undefined =>
  Array.from(event.dataTransfer?.files ?? []).find((file) =>
    file.type.startsWith("image/")
  );

/**
 * First step of georeferencing a scanned site plan: an image dropped on the
 * map opens a dialog to mark the part that holds the map and to say which parcel
 * the map is to show, by default the one in the file name. The scans name the
 * owners, so the image never leaves the browser.
 */
export const SitePlanGeoref = ({
  carma,
  libreMap,
}: AddonComponentProps<"sitePlanGeoref">) => {
  const [, setSelection] = useAddonState("sitePlanGeoref");
  const [source, setSource] = useState<{ file: File; page: number } | null>(
    null
  );
  const [image, setImage] = useState<PlanImage | null>(null);
  const [rect, setRect] = useState<CropRect | null>(null);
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
    if (!source || !rect) {
      return;
    }
    setSelection({ ...source, rect });
    void message.success(
      `Kartenausschnitt übernommen (${rect.width} × ${rect.height} Pixel)`
    );
    const bounds = parcel?.parcelData?.bounds as LngLatBounds | undefined;
    if (bounds) {
      void showAlkis();
      libreMap?.fitBounds(bounds, {
        padding: PARCEL_PADDING_PX,
        maxZoom: PARCEL_MAX_ZOOM,
      });
    }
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
            Kein bekanntes Flurstück, die Karte bleibt stehen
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
