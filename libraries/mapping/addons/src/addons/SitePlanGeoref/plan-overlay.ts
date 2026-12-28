import maplibregl, {
  type CanvasSource,
  type Coordinates,
  type LngLat,
  type Map as MaplibreMap,
  type MapMouseEvent,
  type MapTouchEvent,
} from "maplibre-gl";
import { ARROWS, type CropRect, type Size } from "./crop-rect";
import {
  contains,
  cornersOf,
  movePlan,
  rotatePlan,
  scalePlan,
  toLngLat,
  toUtm,
  type PlanPlacement,
} from "./placement";

const SOURCE_ID = "__site_plan__";
const LAYER_ID = "__site_plan_raster__";

/** the parcel map has to stay readable through the plan */
const PLAN_OPACITY = 0.7;
/** a texture size every GPU takes; a larger cut-out is scaled down to it */
const MAX_CANVAS_SIDE_PX = 4096;
/** the rotate handle's distance from the plan's top edge on the screen */
const ROTATE_HANDLE_PX = 36;
const KEY_STEP_PX = 2;

const CORNER_LABELS = [
  "Größe ändern, Ecke oben links",
  "Größe ändern, Ecke oben rechts",
  "Größe ändern, Ecke unten rechts",
  "Größe ändern, Ecke unten links",
];

export const cropToCanvas = (
  image: HTMLImageElement,
  rect: CropRect
): HTMLCanvasElement => {
  const scale = Math.min(
    1,
    MAX_CANVAS_SIDE_PX / Math.max(rect.width, rect.height)
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(rect.width * scale));
  canvas.height = Math.max(1, Math.round(rect.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No 2d canvas context");
  }
  context.drawImage(
    image,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    0,
    0,
    canvas.width,
    canvas.height
  );
  return canvas;
};

export const mapCorners = (placement: PlanPlacement, size: Size): Coordinates =>
  cornersOf(placement, size).map(toLngLat) as Coordinates;

const handleElement = (label: string, cursor: string): HTMLButtonElement => {
  const element = document.createElement("button");
  element.type = "button";
  element.setAttribute("aria-label", label);
  element.title = label;
  element.className =
    "h-4 w-4 rounded-full border-2 border-solid border-white bg-[#1677ff] p-0 shadow";
  element.style.cursor = cursor;
  // a click on a handle is not a question to the map below it
  element.addEventListener("click", (event) => event.stopPropagation());
  return element;
};

export type PlacedPlan = {
  canvas: HTMLCanvasElement;
  /** the marked part in pixels of the original, the canvas can be smaller */
  size: Size;
  placement: PlanPlacement;
};

/**
 * Draws the plan on top of the map, with handles to move, scale and rotate it,
 * until the returned function is called. `onChange` hears of every finished
 * change.
 */
export const showPlan = (
  map: MaplibreMap,
  { canvas, size, placement: initial }: PlacedPlan,
  onChange: (placement: PlanPlacement) => void
): (() => void) => {
  let placement = initial;

  const attach = () => {
    if (map.getLayer(LAYER_ID)) {
      return;
    }
    try {
      if (!map.getSource(SOURCE_ID)) {
        map.addSource(SOURCE_ID, {
          type: "canvas",
          canvas,
          coordinates: mapCorners(placement, size),
          animate: false,
        });
      }
      map.addLayer({
        id: LAYER_ID,
        type: "raster",
        source: SOURCE_ID,
        paint: { "raster-fade-duration": 0, "raster-opacity": PLAN_OPACITY },
      });
    } catch {
      // the style is still loading; the next styledata comes back here
    }
  };

  /** on the screen, always the same way off the middle of the top edge */
  const rotateHandlePosition = (): LngLat => {
    const [topLeft, topRight] = mapCorners(placement, size).map((corner) =>
      map.project(corner)
    );
    const top = topLeft.add(topRight).div(2);
    const outward = top.sub(map.project(toLngLat(placement.center)));
    return map.unproject(top.add(outward.unit().mult(ROTATE_HANDLE_PX)));
  };

  const addHandle = (
    label: string,
    cursor: string,
    drag: (from: PlanPlacement, to: LngLat) => PlanPlacement
  ) => {
    const element = handleElement(label, cursor);
    const marker = new maplibregl.Marker({ element, draggable: true });
    marker.on("drag", () => update(drag(placement, marker.getLngLat())));
    marker.on("dragend", () => onChange(placement));
    element.addEventListener("keydown", (event) => {
      const arrow = ARROWS[event.key];
      if (!arrow) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const at = map.project(marker.getLngLat());
      at.x += arrow.x * KEY_STEP_PX;
      at.y += arrow.y * KEY_STEP_PX;
      update(drag(placement, map.unproject(at)));
      onChange(placement);
    });
    return marker;
  };

  const cornerHandles = CORNER_LABELS.map((label, index) =>
    addHandle(label, index % 2 ? "nesw-resize" : "nwse-resize", (from, to) =>
      scalePlan(from, size, index, toUtm(to))
    )
  );
  const rotateHandle = addHandle("Drehen", "grab", (from, to) =>
    rotatePlan(from, toUtm(to))
  );

  const placeRotateHandle = () => {
    rotateHandle.setLngLat(rotateHandlePosition());
  };
  const placeHandles = () => {
    mapCorners(placement, size).forEach((corner, index) =>
      cornerHandles[index].setLngLat(corner)
    );
    placeRotateHandle();
  };

  const update = (next: PlanPlacement) => {
    placement = next;
    map
      .getSource<CanvasSource>(SOURCE_ID)
      ?.setCoordinates(mapCorners(placement, size));
    placeHandles();
  };

  /** ends the running drag of the plan itself, if there is one */
  let endMove: (() => void) | undefined;

  const startMove = (event: MapMouseEvent | MapTouchEvent) => {
    const { originalEvent } = event;
    const isPlainPress =
      "touches" in originalEvent
        ? originalEvent.touches.length === 1
        : originalEvent.button === 0 && !originalEvent.ctrlKey;
    const from = toUtm(event.lngLat);
    endMove?.();
    if (
      !isPlainPress ||
      // a handle or another marker lies above the plan
      originalEvent.target !== map.getCanvas() ||
      !contains(placement, size, from)
    ) {
      return;
    }
    // keeps the map from panning
    event.preventDefault();
    const start = placement;
    const onMove = (move: MapMouseEvent | MapTouchEvent) =>
      update(movePlan(start, from, toUtm(move.lngLat)));
    const end = () => {
      map.off("mousemove", onMove);
      map.off("touchmove", onMove);
      window.removeEventListener("mouseup", end);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
      endMove = undefined;
      if (placement !== start) {
        onChange(placement);
      }
    };
    endMove = end;
    map.on("mousemove", onMove);
    map.on("touchmove", onMove);
    // the button can be released outside the map
    window.addEventListener("mouseup", end);
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
  };

  attach();
  placeHandles();
  [...cornerHandles, rotateHandle].forEach((marker) => marker.addTo(map));
  // a layer added or removed in the app replaces the style, and the plan with it
  map.on("styledata", attach);
  map.on("move", placeRotateHandle);
  map.on("mousedown", startMove);
  map.on("touchstart", startMove);

  return () => {
    endMove?.();
    map.off("styledata", attach);
    map.off("move", placeRotateHandle);
    map.off("mousedown", startMove);
    map.off("touchstart", startMove);
    [...cornerHandles, rotateHandle].forEach((marker) => marker.remove());
    if (!map.getStyle()) {
      return;
    }
    if (map.getLayer(LAYER_ID)) {
      map.removeLayer(LAYER_ID);
    }
    if (map.getSource(SOURCE_ID)) {
      map.removeSource(SOURCE_ID);
    }
  };
};
