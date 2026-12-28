import { useEffect, useState } from "react";
import { message, Modal, Pagination, Spin } from "antd";
import { useAddonState } from "../../lib/AddonStateContext";
import type { AddonComponentProps } from "../../lib/registry";
import { stageHostOf } from "../comparing/stage/stage-host";
import { AreaSelector } from "./AreaSelector";
import { fullRect, type CropRect } from "./crop-rect";
import { loadPlanImage, type PlanImage } from "./load-plan-image";

export type SitePlanGeorefConfig = Record<string, never>;

/** the part of a dropped scan that is to be georeferenced */
export type SitePlanSelection = {
  file: File;
  /** page of a multi-page TIFF, counted from 0 */
  page: number;
  /** in pixels of the original image; the file itself is never cropped */
  rect: CropRect;
};

const imageOfDrop = (event: DragEvent): File | undefined =>
  Array.from(event.dataTransfer?.files ?? []).find((file) =>
    file.type.startsWith("image/")
  );

/**
 * First step of georeferencing a scanned site plan: an image dropped on the
 * map opens a dialog to mark the part that holds the map. The scans name the
 * owners, so the image never leaves the browser.
 */
export const SitePlanGeoref = ({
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

  const accept = () => {
    if (!source || !rect) {
      return;
    }
    setSelection({ ...source, rect });
    void message.success(
      `Kartenausschnitt übernommen (${rect.width} × ${rect.height} Pixel)`
    );
    setSource(null);
  };

  return (
    <Modal
      open={source !== null}
      title="Kartenausschnitt wählen"
      okText="Übernehmen"
      cancelText="Abbrechen"
      okButtonProps={{ disabled: !rect }}
      onOk={accept}
      onCancel={() => setSource(null)}
      // a drag that ends beside the dialog must not throw the selection away
      maskClosable={false}
      centered
      width="90vw"
    >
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
