import maplibregl, {
  type CanvasSource,
  type Coordinates,
  type GeoJSONSource,
  type LngLat,
  type Map as MaplibreMap,
  type MapMouseEvent,
  type MapTouchEvent,
} from "maplibre-gl";
import { claimClick, isSelectableHit } from "@carma-mapping/engines/maplibre";
import { findStyleSlot, placeAtSlot } from "../../lib/style-slot";
import { ARROWS, type CropRect, type Point, type Size } from "./crop-rect";
import { pickControlPoints } from "./control-points";
import {
  contains,
  cornersOf,
  errorAt,
  fitPlacement,
  movePlan,
  recenterPlan,
  resizePlan,
  rotatePlan,
  scalePlan,
  toLngLat,
  toUtm,
  type ControlPoint,
  type PlanPlacement,
} from "./placement";
import { crossingOnCanvas } from "./scan-snap";
import { SITE_PLAN_STYLE_SLOT } from "./site-plan-layer-row";

const SOURCE_ID = "__site_plan__";
const LAYER_ID = "__site_plan_raster__";
const OUTLINE_ID = "__site_plan_outline__";

/** the blue other layers draw their selected objects in */
const SELECTION_COLOR = "#3A7CEB";
const SELECTION_WIDTH_PX = 3;

/** the parcel map has to stay readable through the plan */
export const DEFAULT_PLAN_OPACITY = 0.7;
/** while a point is picked in the map below the plan */
const FADED_PLAN_OPACITY = 0.25;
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
  // the control points look for corners in it on every move of the pointer
  const context = canvas.getContext("2d", { willReadFrequently: true });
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

const outlineOf = (placement: PlanPlacement, size: Size): GeoJSON.Polygon => {
  const corners = mapCorners(placement, size);
  return { type: "Polygon", coordinates: [[...corners, corners[0]]] };
};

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

/** a piece of the scan, ready to be drawn */
export type PlanPart = {
  canvas: HTMLCanvasElement;
  /** in pixels of the original, the canvas can be smaller */
  rect: CropRect;
};

export type PlacedPlan = {
  part: PlanPart;
  /** where `part` lies */
  placement: PlanPlacement;
};

/** how well the control points sit */
export type PlanFit = {
  count: number;
  /** the largest distance between a point's two halves, in metres */
  worstError: number;
};

type PlanCallbacks = {
  /** hears of every finished change, with the part it is for */
  onChange: (placement: PlanPlacement, rect: CropRect, fit: PlanFit) => void;
  /** the plan was clicked or dragged; not while control points are picked */
  onSelect: () => void;
};

type OnStep = Parameters<typeof pickControlPoints>[1]["onStep"];

export type PlanOverlay = {
  /**
   * Picks control points in place of the handles until the returned function is
   * called; the points are kept for the next time.
   */
  pickControlPoints: (onStep: OnStep) => () => void;
  setOpacity: (opacity: number) => void;
  /**
   * Takes over a placement set elsewhere; one that `onChange` has given out is
   * ignored. A single control point stays where it is.
   */
  setPlacement: (placement: PlanPlacement) => void;
  /** without handles, and a drag on the plan moves the map */
  setLocked: (locked: boolean) => void;
  /** outlined, and with handles unless it is locked */
  setSelected: (selected: boolean) => void;
  /**
   * Shows another part of the same scan without moving the scan on the ground.
   * Picking has to start anew after it, a point in progress would be off.
   */
  showPart: (part: PlanPart) => void;
  remove: () => void;
};

/**
 * Draws the plan at its row's place in the layer stack, with handles to move, scale and rotate it.
 */
export const showPlan = (
  map: MaplibreMap,
  { part, placement: initial }: PlacedPlan,
  { onChange, onSelect }: PlanCallbacks
): PlanOverlay => {
  let { canvas, rect } = part;
  let placement = initial;
  /** as last left by hand, what the control points start from */
  let handPlacement = initial;
  let points: ControlPoint[] = [];
  let planOpacity = DEFAULT_PLAN_OPACITY;
  let isFaded = false;
  let isLocked = false;
  let isSelected = false;
  let isRemoved = false;
  let stopPicking: (() => void) | undefined;
  /** they come back through the app's state, late and out of date */
  const published = new WeakSet<PlanPlacement>([initial]);

  const publish = () => {
    published.add(placement);
    onChange(placement, rect, {
      count: points.length,
      worstError: Math.max(
        0,
        ...points.map((point) => errorAt(placement, point))
      ),
    });
  };

  const finishByHand = () => {
    handPlacement = placement;
    publish();
  };

  const shownOpacity = () =>
    isFaded ? Math.min(planOpacity, FADED_PLAN_OPACITY) : planOpacity;

  const attach = () => {
    if (map.getLayer(OUTLINE_ID)) {
      return;
    }
    try {
      if (!map.getSource(SOURCE_ID)) {
        map.addSource(SOURCE_ID, {
          type: "canvas",
          canvas,
          coordinates: mapCorners(placement, rect),
          animate: false,
        });
      }
      if (!map.getLayer(LAYER_ID)) {
        map.addLayer({
          id: LAYER_ID,
          type: "raster",
          source: SOURCE_ID,
          paint: {
            "raster-fade-duration": 0,
            "raster-opacity": shownOpacity(),
          },
        });
      }
      if (!map.getSource(OUTLINE_ID)) {
        map.addSource(OUTLINE_ID, {
          type: "geojson",
          data: outlineOf(placement, rect),
        });
      }
      map.addLayer({
        id: OUTLINE_ID,
        type: "line",
        source: OUTLINE_ID,
        layout: {
          "line-join": "round",
          visibility: isSelected ? "visible" : "none",
        },
        paint: {
          "line-color": SELECTION_COLOR,
          "line-width": SELECTION_WIDTH_PX,
        },
      });
    } catch {
      // the style is still loading; the next styledata comes back here
    }
  };

  const attachInOrder = () => {
    attach();
    placeAtSlot(
      map,
      [LAYER_ID, OUTLINE_ID],
      findStyleSlot(map, SITE_PLAN_STYLE_SLOT)?.placeholderId
    );
  };

  /** on the screen, always the same way off the middle of the top edge */
  const rotateHandlePosition = (): LngLat => {
    const [topLeft, topRight] = mapCorners(placement, rect).map((corner) =>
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
    marker.on("dragend", finishByHand);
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
      finishByHand();
    });
    return marker;
  };

  const cornerHandles = CORNER_LABELS.map((label, index) =>
    addHandle(label, index % 2 ? "nesw-resize" : "nwse-resize", (from, to) =>
      scalePlan(from, rect, index, toUtm(to))
    )
  );
  const rotateHandle = addHandle("Drehen", "grab", (from, to) =>
    rotatePlan(from, toUtm(to))
  );

  const placeRotateHandle = () => {
    rotateHandle.setLngLat(rotateHandlePosition());
  };
  const placeHandles = () => {
    mapCorners(placement, rect).forEach((corner, index) =>
      cornerHandles[index].setLngLat(corner)
    );
    placeRotateHandle();
  };

  const update = (next: PlanPlacement) => {
    placement = next;
    map
      .getSource<CanvasSource>(SOURCE_ID)
      ?.setCoordinates(mapCorners(placement, rect));
    map
      .getSource<GeoJSONSource>(OUTLINE_ID)
      ?.setData(outlineOf(placement, rect));
    placeHandles();
  };

  /** ends the running drag of the plan itself, if there is one */
  let endMove: (() => void) | undefined;
  /** where the last press hit the plan, locked or not */
  let pressedAt: MapMouseEvent["point"] | null = null;

  const startMove = (event: MapMouseEvent | MapTouchEvent) => {
    const { originalEvent } = event;
    const isPlainPress =
      "touches" in originalEvent
        ? originalEvent.touches.length === 1
        : originalEvent.button === 0 && !originalEvent.ctrlKey;
    const from = toUtm(event.lngLat);
    endMove?.();
    pressedAt = null;
    if (
      stopPicking ||
      !isPlainPress ||
      // a handle or another marker lies above the plan
      originalEvent.target !== map.getCanvas() ||
      !contains(placement, rect, from)
    ) {
      return;
    }
    pressedAt = event.point;
    if (isLocked) {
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
        finishByHand();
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

  /** by something of a layer above the plan, which then gets the click */
  const isCoveredAt = (point: MapMouseEvent["point"]): boolean => {
    const order = map.getLayersOrder();
    const layers = order.slice(order.indexOf(OUTLINE_ID) + 1);
    return map.queryRenderedFeatures(point, { layers }).some(isSelectableHit);
  };

  /** ahead of the map, which would answer with the feature below the plan */
  const onClick = (event: MouseEvent) => {
    if (
      pressedAt &&
      event.target === map.getCanvas() &&
      !isCoveredAt(pressedAt)
    ) {
      claimClick(event);
      onSelect();
    }
  };

  const handles = [...cornerHandles, rotateHandle];
  const showHandles = () =>
    handles.forEach((marker) =>
      isSelected && !stopPicking && !isLocked
        ? marker.addTo(map)
        : marker.remove()
    );

  const setLocked = (next: boolean) => {
    if (next === isLocked) {
      return;
    }
    endMove?.();
    isLocked = next;
    showHandles();
  };

  const setSelected = (next: boolean) => {
    isSelected = next;
    showHandles();
    if (map.getLayer(OUTLINE_ID)) {
      map.setLayoutProperty(
        OUTLINE_ID,
        "visibility",
        isSelected ? "visible" : "none"
      );
    }
  };

  const setPlacement = (next: PlanPlacement) => {
    // a new plan's placement reaches the overlay of the last one as well
    if (isRemoved || published.has(next)) {
      return;
    }
    update(points.length === 1 ? fitPlacement(next, points) ?? next : next);
    finishByHand();
  };

  const applyOpacity = () => {
    if (map.getLayer(LAYER_ID)) {
      map.setPaintProperty(LAYER_ID, "raster-opacity", shownOpacity());
    }
  };
  const setOpacity = (next: number) => {
    planOpacity = next;
    applyOpacity();
  };

  /** both in image pixels from the middle of the part shown */
  const crossingAt = (at: Point, radius: number): Point | null => {
    const scale = canvas.width / rect.width;
    const found = crossingOnCanvas(
      canvas,
      {
        x: (at.x + rect.width / 2) * scale,
        y: (at.y + rect.height / 2) * scale,
      },
      radius * scale
    );
    return (
      found && {
        x: found.x / scale - rect.width / 2,
        y: found.y / scale - rect.height / 2,
      }
    );
  };

  const endPicking = () => {
    if (!stopPicking) {
      return;
    }
    stopPicking();
    stopPicking = undefined;
    showHandles();
  };

  const startPicking = (onStep: OnStep) => {
    endPicking();
    endMove?.();
    handles.forEach((marker) => marker.remove());
    stopPicking = pickControlPoints(map, {
      getPlacement: () => placement,
      isOnPlan: (point) => contains(placement, rect, point),
      crossingAt,
      getPoints: () => points,
      setPoints: (next) => {
        const fitted = fitPlacement(handPlacement, next);
        // a removal always goes through, whatever the rest is good for
        if (!fitted && next.length > points.length) {
          return false;
        }
        points = next;
        if (fitted) {
          update(fitted);
        }
        publish();
        return true;
      },
      resize: (factor) => {
        // kept as set by hand, so that removing the point keeps the size
        handPlacement = resizePlan(placement, rect, factor);
        update(fitPlacement(handPlacement, points) ?? handPlacement);
        publish();
      },
      setFaded: (faded) => {
        isFaded = faded;
        applyOpacity();
      },
      onStep,
    });
    return endPicking;
  };

  const detach = () => {
    for (const id of [OUTLINE_ID, LAYER_ID]) {
      if (map.getLayer(id)) {
        map.removeLayer(id);
      }
    }
    for (const id of [OUTLINE_ID, SOURCE_ID]) {
      if (map.getSource(id)) {
        map.removeSource(id);
      }
    }
  };

  const showPart = (next: PlanPart) => {
    endMove?.();
    const offset = {
      x: next.rect.x + next.rect.width / 2 - (rect.x + rect.width / 2),
      y: next.rect.y + next.rect.height / 2 - (rect.y + rect.height / 2),
    };
    ({ canvas, rect } = next);
    placement = recenterPlan(placement, offset);
    handPlacement = recenterPlan(handPlacement, offset);
    points = points.map(({ plan, ground }) => ({
      plan: { x: plan.x - offset.x, y: plan.y - offset.y },
      ground,
    }));
    // a canvas source keeps the canvas it was made with
    detach();
    attachInOrder();
    placeHandles();
    publish();
  };

  attachInOrder();
  placeHandles();
  // a layer added, removed or moved in the app replaces the style, and the plan
  // with it
  map.on("styledata", attachInOrder);
  map.on("move", placeRotateHandle);
  map.on("mousedown", startMove);
  map.on("touchstart", startMove);
  map.getCanvasContainer().addEventListener("click", onClick, true);

  const remove = () => {
    isRemoved = true;
    endPicking();
    endMove?.();
    map.off("styledata", attachInOrder);
    map.off("move", placeRotateHandle);
    map.off("mousedown", startMove);
    map.off("touchstart", startMove);
    map.getCanvasContainer().removeEventListener("click", onClick, true);
    handles.forEach((marker) => marker.remove());
    if (map.getStyle()) {
      detach();
    }
  };

  return {
    pickControlPoints: startPicking,
    setOpacity,
    setPlacement,
    setLocked,
    setSelected,
    showPart,
    remove,
  };
};
