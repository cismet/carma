import { useEffect, type RefObject } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { useControlBoxes } from "@carma-mapping/map-controls-layout";

import { onPhotoScale } from "../utils/previewPan";

/** room kept between a button and a control above, below or beside it, CSS pixels */
const GAP_PX = 8;

/**
 * Marks a group of buttons along the image's top or bottom edge. The marked
 * element stays where the layout puts it, so it tells where the group
 * belongs; its only child is the part that moves.
 */
export const IMAGE_ACTION_EDGE_ATTRIBUTE = "data-oblique-edge";

export type ImageActionEdge = "top" | "bottom";

type Edges = { left: number; top: number; right: number; bottom: number };

/**
 * How far a group must move to clear every control, CSS pixels, starting
 * from `from`: down for the top edge, up (negative) for the bottom edge.
 * A group beside a control stays; one that would run under it moves past
 * it, and past the next control should it land under that one.
 */
const clearance = (
  rect: DOMRect,
  edge: ImageActionEdge,
  controls: readonly Edges[],
  from = 0
): number => {
  let top = rect.top + from;
  // each pass moves past one control, so there are at most that many
  for (let pass = 0; pass < controls.length; pass++) {
    const hit = controls.find(
      (control) =>
        rect.left < control.right + GAP_PX &&
        rect.right + GAP_PX > control.left &&
        top < control.bottom + GAP_PX &&
        top + rect.height + GAP_PX > control.top
    );
    if (!hit) break;
    top = edge === "top" ? hit.bottom + GAP_PX : hit.top - GAP_PX - rect.height;
  }
  return Math.round(top - rect.top);
};

/**
 * The one shift for all groups along an edge, so they stay on one line:
 * as far as the group that has to move furthest, then checked again at
 * that height, as a group that had room may land under another control.
 */
const edgeShift = (
  rects: readonly DOMRect[],
  edge: ImageActionEdge,
  controls: readonly Edges[]
): number => {
  let shift = 0;
  // every pass moves on past at least one more control
  for (let pass = 0; pass <= controls.length; pass++) {
    const needed = rects.map((rect) => clearance(rect, edge, controls, shift));
    const next =
      edge === "top" ? Math.max(shift, ...needed) : Math.min(shift, ...needed);
    if (next === shift) break;
    shift = next;
  }
  return shift;
};

/**
 * Keeps the buttons on the image clear of the map's controls, wherever the
 * controls layout draws them: the layer bar, the ribbon while it is open,
 * the search field, the info boxes. Once the image is bigger than the
 * screen its buttons stop at the screen's insets, which clear the app's
 * header and the control column but not the rest. A group that runs under
 * a control moves past it, the top ones down and the bottom ones up, and
 * the other groups along that edge move with it, so "Rückmeldung" and the
 * close button stay on one line. They go back as soon as the image has
 * moved on and there is room beside the controls again (wupp #4232,
 * point 9). Checked on every rendered frame, as the image moves with the
 * map, and whenever the controls change.
 */
export const useImageActionsClearOfControls = ({
  map,
  rootRef,
  enabled,
}: {
  map: MaplibreMap | null;
  rootRef: RefObject<HTMLElement>;
  enabled: boolean;
}): void => {
  const controlBoxes = useControlBoxes();

  useEffect(() => {
    const root = rootRef.current;
    if (!map || !enabled || !root || !controlBoxes) return undefined;

    const shifts = new WeakMap<HTMLElement, number>();
    const groups = () =>
      root.querySelectorAll<HTMLElement>(`[${IMAGE_ACTION_EDGE_ATTRIBUTE}]`);
    const mover = (group: HTMLElement): HTMLElement | null =>
      group.firstElementChild instanceof HTMLElement
        ? group.firstElementChild
        : null;

    const update = () => {
      // nothing of the preview itself counts as a control
      const controls = controlBoxes
        .get()
        .filter(
          ({ element }) => !root.contains(element) && !element.contains(root)
        )
        .map(({ rect }) => rect);
      const byEdge = new Map<ImageActionEdge, HTMLElement[]>();
      for (const group of groups()) {
        const edge: ImageActionEdge =
          group.getAttribute(IMAGE_ACTION_EDGE_ATTRIBUTE) === "bottom"
            ? "bottom"
            : "top";
        byEdge.set(edge, [...(byEdge.get(edge) ?? []), group]);
      }
      for (const [edge, edgeGroups] of byEdge) {
        const shift = edgeShift(
          edgeGroups.map((group) => group.getBoundingClientRect()),
          edge,
          controls
        );
        for (const group of edgeGroups) {
          const moving = mover(group);
          if (!moving || shift === (shifts.get(moving) ?? 0)) continue;
          shifts.set(moving, shift);
          moving.style.transform = shift !== 0 ? `translateY(${shift}px)` : "";
        }
      }
    };

    update();
    map.on("render", update);
    map.on("resize", update);
    const stopScale = onPhotoScale(map, update);
    const stopControls = controlBoxes.subscribe(update);
    return () => {
      stopControls();
      stopScale();
      map.off("render", update);
      map.off("resize", update);
      for (const group of groups()) {
        const moving = mover(group);
        if (moving) moving.style.transform = "";
      }
    };
  }, [map, rootRef, enabled, controlBoxes]);
};
