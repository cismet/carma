import { describe, expect, it, vi } from "vitest";

import {
  addonControlRows,
  BRING_CONFIG_HINT,
  DECLARED_CONFIG_HINT,
  switchAddon,
} from "./addon-control";
import {
  applyAddonOverrides,
  EMPTY_ADDON_OVERRIDES,
  type AddonOverridesState,
} from "./addon-overrides";
import {
  loadAddonOverrides,
  saveAddonOverrides,
} from "./addon-overrides-storage";
import {
  ALWAYS_ON_HINT,
  MANAGER_HINT,
  NEEDS_STORE_HINT,
  PER_LAYER_HINT,
} from "./addon-rows";
import { normalizeAddonEntries, type AddonEntry } from "./registry";

// the registry reaches the annotation addon, whose excalidraw wants a real
// canvas the moment it loads
vi.mock("../addons/Annotation", () => ({
  AnnotationControl: () => null,
  AnnotationOverlay: () => null,
}));

const addons: AddonEntry[] = [
  { addon: "cameraRestriction", config: { mode: "unless3dLayersActive" } },
  "assistantBridge",
  "measurementsApi",
];

const rowOf = (
  kind: string,
  overrides?: AddonOverridesState,
  hasStore = true
) =>
  addonControlRows({ addons, overrides, hasStore }).find(
    (row) => row.kind === kind
  );

const switched = (
  overrides: AddonOverridesState | undefined,
  ...[kind, enabled, config]: [string, boolean, Record<string, unknown>?]
): AddonOverridesState => {
  const result = switchAddon(
    { addons, overrides, hasStore: true },
    kind,
    enabled,
    config
  );
  if (result.ok === false) {
    throw new Error(result.reason);
  }
  return result.overrides;
};

const reasonOf = (...args: Parameters<typeof switchAddon>) => {
  const result = switchAddon(...args);
  return result.ok === false ? result.reason : undefined;
};

describe("addonControlRows", () => {
  it("says what is declared, what is on and what an AI may not switch", () => {
    expect(rowOf("cameraRestriction")).toMatchObject({
      name: "Kamerasperre",
      declared: true,
      mounted: true,
      lockedReason: undefined,
      blockAgents: undefined,
    });
    expect(rowOf("assistantBridge")?.blockAgents).toBe(true);
    expect(rowOf("addonManager")).toMatchObject({
      blockAgents: true,
      lockedReason: MANAGER_HINT,
    });
    expect(rowOf("zoomToExtent")?.lockedReason).toBe(PER_LAYER_HINT);
    expect(rowOf("compareSwipe")?.lockedReason).toBe(BRING_CONFIG_HINT);
  });

  it("has the map on every page, declared or not", () => {
    expect(rowOf("map", undefined, false)).toMatchObject({
      declared: false,
      mounted: true,
      lockedReason: ALWAYS_ON_HINT,
    });
  });

  it("locks what works on the geoportal's store in an app without one", () => {
    // declared, and still not running
    expect(rowOf("measurementsApi", undefined, false)).toMatchObject({
      declared: true,
      mounted: false,
      lockedReason: NEEDS_STORE_HINT,
    });
    expect(rowOf("dataLayersApi", undefined, false)?.lockedReason).toBe(
      NEEDS_STORE_HINT
    );
    expect(rowOf("dataLayersApi")?.lockedReason).toBeUndefined();
    expect(rowOf("cameraRestriction", undefined, false)?.mounted).toBe(true);
    expect(rowOf("assistantBridge", undefined, false)?.mounted).toBe(true);
  });
});

describe("switchAddon", () => {
  const view = { addons, overrides: undefined, hasStore: true };

  it("switches a declared addon off and on again with the route's settings", () => {
    const off = switched(undefined, "cameraRestriction", false);
    expect(rowOf("cameraRestriction", off)?.mounted).toBe(false);
    const on = switched(off, "cameraRestriction", true);
    expect(
      applyAddonOverrides(normalizeAddonEntries(addons), on).find(
        ({ kind }) => kind === "cameraRestriction"
      )?.config
    ).toEqual({ mode: "unless3dLayersActive" });
  });

  it("does not replace the settings of the route", () => {
    expect(reasonOf(view, "cameraRestriction", true, { mode: "never" })).toBe(
      DECLARED_CONFIG_HINT
    );
  });

  it("switches an addon that needs settings only when they come along", () => {
    expect(reasonOf(view, "compareSwipe", true)).toBe(BRING_CONFIG_HINT);

    const on = switched(undefined, "compareSwipe", true, { initial: 40 });
    expect(rowOf("compareSwipe", on)).toMatchObject({
      mounted: true,
      lockedReason: undefined,
    });
    expect(
      applyAddonOverrides(normalizeAddonEntries(addons), on).find(
        ({ kind }) => kind === "compareSwipe"
      )?.config
    ).toEqual({ initial: 40 });

    const off = switched(on, "compareSwipe", false);
    expect(rowOf("compareSwipe", off)?.mounted).toBe(false);
    expect(off.configs).toEqual({});
  });

  it("refuses unknown kinds and kinds that belong to a layer", () => {
    expect(reasonOf(view, "nope", true)).toContain("nope");
    expect(reasonOf(view, "alwaysOnTop", true, {})).toBe(PER_LAYER_HINT);
    expect(reasonOf(view, "addonManager", false)).toBe(MANAGER_HINT);
    expect(reasonOf(view, "map", false)).toBe(ALWAYS_ON_HINT);
    expect(
      reasonOf({ ...view, hasStore: false }, "measurementsApi", true)
    ).toBe(NEEDS_STORE_HINT);
  });
});

describe("stored overrides", () => {
  it("leaves out addons that were switched on with settings", () => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    });
    try {
      const overrides = switched(
        switched(EMPTY_ADDON_OVERRIDES, "freeCamera", true),
        "compareSwipe",
        true,
        {}
      );
      saveAddonOverrides(overrides, "test");
      expect(loadAddonOverrides("test")).toEqual({
        suspended: [],
        enabled: ["freeCamera"],
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
