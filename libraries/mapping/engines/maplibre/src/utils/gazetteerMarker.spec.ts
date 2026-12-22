import { faHome, faMapMarker } from "@fortawesome/free-solid-svg-icons";
import type { Map as MaplibreMap, Marker } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import {
  publishGazetteerMarker,
  registerGazetteerMarkerRenderer,
} from "./gazetteerMarker";

describe("gazetteer marker presentation", () => {
  it("uses the current hit on entering 3D and releases it on return to 2D", () => {
    const map = {} as MaplibreMap;
    const marker = {} as Marker;
    const clear = publishGazetteerMarker(map, marker, "home");
    const dispose = vi.fn();
    const render = vi.fn(() => dispose);
    const leave = registerGazetteerMarkerRenderer(map, render);
    expect(render).toHaveBeenCalledWith(marker, faHome);
    leave();
    expect(dispose).toHaveBeenCalledTimes(1);
    clear();
    expect(render).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("updates only its own map and disposes each drop when the hit changes", () => {
    const map = {} as MaplibreMap;
    const dispose = vi.fn();
    const render = vi.fn(() => dispose);
    const leave = registerGazetteerMarkerRenderer(map, render);
    const clearOther = publishGazetteerMarker(
      {} as MaplibreMap,
      {} as Marker,
      "home"
    );
    expect(render).not.toHaveBeenCalled();
    const clear = publishGazetteerMarker(map, {} as Marker, "home");
    clear();
    expect(dispose).toHaveBeenCalledTimes(1);
    const marker = {} as Marker;
    const clearNext = publishGazetteerMarker(map, marker, "unknown");
    expect(render).toHaveBeenLastCalledWith(marker, faMapMarker);
    clearNext();
    clearOther();
    leave();
    expect(dispose).toHaveBeenCalledTimes(2);
  });
});
