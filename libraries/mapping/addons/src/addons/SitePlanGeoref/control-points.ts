import maplibregl, { type Map as MaplibreMap } from "maplibre-gl";
import { SNAP_RADIUS_PX, startAlkisSnap } from "./alkis-snap";
import type { Point } from "./crop-rect";
import {
  errorAt,
  planToUtm,
  toLngLat,
  toUtm,
  utmToPlan,
  type ControlPoint,
  type PlanPlacement,
  type UtmPoint,
} from "./placement";

/**
 * where the next click belongs: on the plan, or in the map below it; at
 * "resize" on the plan as well, and the wheel scales it around its only point
 */
export type PickStep = "plan" | "resize" | "ground";

/** a press that travels further than this pans the map */
const CLICK_TOLERANCE_PX = 3;
/** one or two points always fit, their error says nothing below this */
const VISIBLE_ERROR_M = 0.005;

export const isVisibleError = (pointCount: number, error: number): boolean =>
  pointCount > 2 || error >= VISIBLE_ERROR_M;

export const formatMeters = (meters: number): string =>
  `${meters.toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} m`;

/** about 2 % per notch of a mouse wheel */
const RESIZE_PER_WHEEL_PX = 0.0002;
/** with Ctrl, about 0.2 % per notch */
const FINE_RESIZE = 0.1;
/** with Shift, about 10 % per notch */
const COARSE_RESIZE = 5;
/** for browsers that report the wheel in lines */
const WHEEL_LINE_PX = 40;

/** a ring that leaves the spot itself visible and lets clicks through */
const ringElement = (color: string): HTMLDivElement => {
  const element = document.createElement("div");
  element.className =
    "pointer-events-none h-4 w-4 rounded-full border-2 border-solid";
  element.style.borderColor = color;
  return element;
};

const pointElement = (
  number: number,
  error: number | null,
  onRemove: () => void
): HTMLDivElement => {
  const element = ringElement("#1677ff");
  const label = document.createElement("button");
  label.type = "button";
  label.title = `Passpunkt ${number} entfernen`;
  const errorText = error === null ? "" : ` · ${formatMeters(error)}`;
  label.textContent = `${number}${errorText} ✕`;
  label.setAttribute(
    "aria-label",
    `${label.title}${error === null ? "" : `, Abweichung${errorText}`}`
  );
  label.className =
    "pointer-events-auto absolute bottom-full left-full cursor-pointer whitespace-nowrap rounded border-0 bg-[#1677ff] px-1.5 py-0.5 text-xs tabular-nums text-white shadow";
  label.addEventListener("click", (event) => {
    event.stopPropagation();
    onRemove();
  });
  element.append(label);
  return element;
};

type PickOptions = {
  getPlacement: () => PlanPlacement;
  isOnPlan: (point: UtmPoint) => boolean;
  /** the line crossing in the scan near a spot on the plan, if there is one */
  crossingAt: (plan: Point, radius: number) => Point | null;
  getPoints: () => ControlPoint[];
  /** false when the plan can not be fitted to them, they are not taken then */
  setPoints: (points: ControlPoint[]) => boolean;
  /** scales the plan around its only point */
  resize: (factor: number) => void;
  setFaded: (faded: boolean) => void;
  /** `isPointRejected` when the last point was not taken */
  onStep: (step: PickStep, isPointRejected: boolean) => void;
};

/**
 * Takes the map's clicks in turn as a point on the plan and the same point on
 * the ground, and fits the plan after every pair, until the returned function
 * is called. Unless Alt is held, the point on the plan snaps to line crossings
 * in the scan and the one on the ground to ALKIS corners.
 */
export const pickControlPoints = (
  map: MaplibreMap,
  {
    getPlacement,
    isOnPlan,
    crossingAt,
    getPoints,
    setPoints,
    resize,
    setFaded,
    onStep,
  }: PickOptions
): (() => void) => {
  const container = map.getCanvasContainer();
  const canvas = map.getCanvas();
  let pending: { plan: Point; marker: maplibregl.Marker } | null = null;
  let markers: maplibregl.Marker[] = [];
  let pressedAt: Point | null = null;
  const snap = startAlkisSnap(map);
  const snapMarker = new maplibregl.Marker({ element: ringElement("#52c41a") });
  let lastMove: PointerEvent | null = null;

  const drawPoints = () => {
    markers.forEach((marker) => marker.remove());
    const points = getPoints();
    markers = points.map((point, index) => {
      const error = errorAt(getPlacement(), point);
      return new maplibregl.Marker({
        element: pointElement(
          index + 1,
          isVisibleError(points.length, error) ? error : null,
          () => {
            setPoints(getPoints().filter((other) => other !== point));
            // the plan has moved, and a point waiting for its partner with it
            setPending(null);
            drawPoints();
          }
        ),
      })
        .setLngLat(toLngLat(point.ground))
        .addTo(map);
    });
  };

  /** from two points on they give the scale themselves */
  const canResize = () => !pending && getPoints().length === 1;

  const announceStep = (isPointRejected = false) =>
    onStep(
      pending ? "ground" : canResize() ? "resize" : "plan",
      isPointRejected
    );

  const setPending = (plan: Point | null, isPointRejected = false) => {
    pending?.marker.remove();
    pending = plan && {
      plan,
      marker: new maplibregl.Marker({ element: ringElement("#fa541c") })
        .setLngLat(toLngLat(planToUtm(getPlacement(), plan)))
        .addTo(map),
    };
    setFaded(pending !== null);
    showSnap(false);
    announceStep(isPointRejected);
  };

  const screenAt = (event: MouseEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const groundAt = (event: MouseEvent): UtmPoint => {
    const { x, y } = screenAt(event);
    return toUtm(map.unproject([x, y]));
  };

  /** the crossing in the scan that a click there would take */
  const planCrossingAt = (event: MouseEvent): Point | null => {
    const at = groundAt(event);
    if (!isOnPlan(at)) {
      return null;
    }
    const { x, y } = screenAt(event);
    const rim = toUtm(map.unproject([x + SNAP_RADIUS_PX, y]));
    const placement = getPlacement();
    return crossingAt(
      utmToPlan(placement, at),
      Math.hypot(rim[0] - at[0], rim[1] - at[1]) / placement.metersPerPixel
    );
  };

  const cornerAt = (event: MouseEvent): [number, number] | null => {
    if (pending) {
      return snap.cornerAt(screenAt(event));
    }
    const crossing = planCrossingAt(event);
    return crossing && toLngLat(planToUtm(getPlacement(), crossing));
  };

  /** rings the corner a click at the pointer would take */
  const showSnap = (isAltHeld: boolean) => {
    const corner =
      !isAltHeld && lastMove?.target === canvas ? cornerAt(lastMove) : null;
    if (corner) {
      snapMarker.setLngLat(corner).addTo(map);
    } else {
      snapMarker.remove();
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    lastMove = event;
    showSnap(event.altKey);
  };

  /** the map has moved below a resting pointer, or its tiles have come in */
  const onIdle = () => showSnap(lastMove?.altKey ?? false);

  const onPointerDown = (event: PointerEvent) => {
    pressedAt = { x: event.clientX, y: event.clientY };
  };

  const onClick = (event: MouseEvent) => {
    if (event.target !== canvas) {
      return;
    }
    // the map would answer with the info of the feature below
    event.stopPropagation();
    if (
      pressedAt &&
      Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) >
        CLICK_TOLERANCE_PX
    ) {
      return;
    }
    if (!pending) {
      const at = groundAt(event);
      if (isOnPlan(at)) {
        const crossing = event.altKey ? null : planCrossingAt(event);
        setPending(crossing ?? utmToPlan(getPlacement(), at));
      }
      return;
    }
    const corner = event.altKey ? null : snap.cornerAt(screenAt(event));
    const taken = setPoints([
      ...getPoints(),
      {
        plan: pending.plan,
        ground: corner
          ? toUtm({ lng: corner[0], lat: corner[1] })
          : groundAt(event),
      },
    ]);
    setPending(null, !taken);
    drawPoints();
  };

  const onWheel = (event: WheelEvent) => {
    // beside the plan the map zooms
    if (!canResize() || !isOnPlan(groundAt(event))) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    // with Shift browsers turn the wheel sideways
    const delta = event.deltaY || event.deltaX;
    const pixels =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? delta * WHEEL_LINE_PX
        : delta;
    if (pixels === 0) {
      return;
    }
    const detail = event.ctrlKey
      ? FINE_RESIZE
      : event.shiftKey
      ? COARSE_RESIZE
      : 1;
    resize(Math.exp(-pixels * RESIZE_PER_WHEEL_PX * detail));
    drawPoints();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && pending) {
      setPending(null);
    }
    onAltKey(event);
  };

  const onAltKey = (event: KeyboardEvent) => {
    if (event.key === "Alt") {
      // on Windows it would move the focus to the browser's menu
      event.preventDefault();
      showSnap(event.type === "keydown");
    }
  };

  // two points in quick succession are not a double click
  const doubleClickZoomWasOn = map.doubleClickZoom.isEnabled();
  map.doubleClickZoom.disable();
  const previousCursor = canvas.style.cursor;
  canvas.style.cursor = "crosshair";
  container.addEventListener("pointerdown", onPointerDown, true);
  container.addEventListener("pointermove", onPointerMove, true);
  container.addEventListener("click", onClick, true);
  container.addEventListener("wheel", onWheel, {
    capture: true,
    passive: false,
  });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onAltKey);
  map.on("idle", onIdle);
  drawPoints();
  announceStep();

  return () => {
    container.removeEventListener("pointerdown", onPointerDown, true);
    container.removeEventListener("pointermove", onPointerMove, true);
    container.removeEventListener("click", onClick, true);
    container.removeEventListener("wheel", onWheel, true);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onAltKey);
    map.off("idle", onIdle);
    snapMarker.remove();
    snap.remove();
    canvas.style.cursor = previousCursor;
    if (doubleClickZoomWasOn) {
      map.doubleClickZoom.enable();
    }
    pending?.marker.remove();
    markers.forEach((marker) => marker.remove());
    setFaded(false);
  };
};
