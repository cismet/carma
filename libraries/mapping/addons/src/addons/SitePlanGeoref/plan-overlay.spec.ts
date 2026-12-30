import maplibregl, { type Map as MaplibreMap } from "maplibre-gl";
import { afterEach, expect, it, vi } from "vitest";

import { isClickClaimed } from "@carma-mapping/engines/maplibre";

import { toLngLat, type PlanPlacement } from "./placement";
import { showPlan } from "./plan-overlay";

const OUTLINE_ID = "__site_plan_outline__";
const placement = {
  center: [370000, 5676000],
  metersPerPixel: 0.06,
  rotation: 0,
} as PlanPlacement;

afterEach(() => vi.restoreAllMocks());

const setup = () => {
  const addTo = vi.spyOn(maplibregl.Marker.prototype, "addTo").mockReturnThis();
  type FakeLayer = { id: string; layout?: { visibility?: string } };
  const layers = new Map<string, FakeLayer>();
  const listeners = new Map<string, (event: unknown) => void>();
  const container = document.createElement("div");
  const canvas = container.appendChild(document.createElement("canvas"));
  const covering: unknown[] = [];
  const map = {
    getLayer: (id: string) => layers.get(id),
    addLayer: (layer: FakeLayer) => layers.set(layer.id, layer),
    getLayersOrder: () => [...layers.keys(), "above"],
    getSource: () => undefined,
    addSource: () => undefined,
    setLayoutProperty: (id: string, _: string, visibility: string) => {
      layers.set(id, { id, layout: { visibility } });
    },
    queryRenderedFeatures: (_: unknown, { layers }: { layers: string[] }) => {
      expect(layers).toEqual(["above"]);
      return covering;
    },
    project: () => new maplibregl.Point(0, 0),
    unproject: () => new maplibregl.LngLat(7, 51),
    on: (type: string, listener: (event: unknown) => void) =>
      listeners.set(type, listener),
    off: () => undefined,
    getCanvas: () => canvas,
    getCanvasContainer: () => container,
  };
  const onSelect = vi.fn();
  const overlay = showPlan(
    map as unknown as MaplibreMap,
    {
      part: { canvas, rect: { x: 0, y: 0, width: 400, height: 200 } },
      placement,
    },
    { onChange: vi.fn(), onSelect }
  );
  const click = () => {
    const preventDefault = vi.fn();
    listeners.get("mousedown")?.({
      originalEvent: { button: 0, ctrlKey: false, target: canvas },
      lngLat: maplibregl.LngLat.convert(toLngLat(placement.center)),
      point: new maplibregl.Point(5, 5),
      preventDefault,
    });
    window.dispatchEvent(new Event("mouseup"));
    const event = new MouseEvent("click", { bubbles: true });
    canvas.dispatchEvent(event);
    return {
      isClaimed: isClickClaimed(event),
      isPanKept: !preventDefault.mock.calls.length,
    };
  };
  const outline = () => layers.get(OUTLINE_ID)?.layout?.visibility;
  return { addTo, click, covering, onSelect, outline, overlay };
};

it("shows handles and outline only while the plan is selected", () => {
  const { addTo, outline, overlay } = setup();
  expect(addTo).not.toHaveBeenCalled();
  expect(outline()).toBe("none");
  overlay.setSelected(true);
  expect(addTo).toHaveBeenCalledTimes(5);
  expect(outline()).toBe("visible");
  overlay.setSelected(false);
  expect(outline()).toBe("none");
});

it("is selected by a click when locked, without handles or a drag", () => {
  const { addTo, click, onSelect, outline, overlay } = setup();
  overlay.setLocked(true);
  expect(click()).toEqual({ isClaimed: true, isPanKept: true });
  expect(onSelect).toHaveBeenCalledOnce();
  overlay.setSelected(true);
  expect(addTo).not.toHaveBeenCalled();
  expect(outline()).toBe("visible");
});

it("leaves the click to a feature above the plan", () => {
  const { click, covering, onSelect } = setup();
  covering.push({ layer: { id: "above" }, properties: {} });
  expect(click().isClaimed).toBe(false);
  expect(onSelect).not.toHaveBeenCalled();
});
