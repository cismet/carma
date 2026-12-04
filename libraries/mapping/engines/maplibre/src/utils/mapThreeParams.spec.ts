import { describe, expect, it, vi } from "vitest";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  getMapThreeColorField,
  setMapThreeColorField,
  subscribeMapThreeRuntimeParams,
} from "./mapThreeParams";

describe("setMapThreeColorField", () => {
  it("is unset until a series sets it, and notifies listeners only on change", () => {
    const map = {} as MaplibreMap;
    const listener = vi.fn();
    const unsubscribe = subscribeMapThreeRuntimeParams(map, listener);

    expect(getMapThreeColorField(map)).toBeUndefined();

    setMapThreeColorField(map, "farbe_ndvi_2021");
    expect(getMapThreeColorField(map)).toBe("farbe_ndvi_2021");
    expect(listener).toHaveBeenCalledTimes(1);

    setMapThreeColorField(map, "farbe_ndvi_2021");
    expect(listener).toHaveBeenCalledTimes(1);

    setMapThreeColorField(map, undefined);
    expect(getMapThreeColorField(map)).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
  });

  it("keeps the field per map instance", () => {
    const first = {} as MaplibreMap;
    const second = {} as MaplibreMap;
    setMapThreeColorField(first, "farbe_msi_2024");
    expect(getMapThreeColorField(first)).toBe("farbe_msi_2024");
    expect(getMapThreeColorField(second)).toBeUndefined();
  });

  it("recolours only the owner's layer, and lets an unowned series reach the rest", () => {
    const map = {} as MaplibreMap;
    setMapThreeColorField(map, "farbe_msi_2022", "vitality");
    expect(getMapThreeColorField(map, "vitality")).toBe("farbe_msi_2022");
    expect(getMapThreeColorField(map, "other-trees")).toBeUndefined();
    expect(getMapThreeColorField(map)).toBeUndefined();

    setMapThreeColorField(map, "farbe_ndvi_2021");
    expect(getMapThreeColorField(map, "other-trees")).toBe("farbe_ndvi_2021");
    // the owner's own series wins over the unowned one
    expect(getMapThreeColorField(map, "vitality")).toBe("farbe_msi_2022");

    setMapThreeColorField(map, undefined, "vitality");
    expect(getMapThreeColorField(map, "vitality")).toBe("farbe_ndvi_2021");
  });
});
