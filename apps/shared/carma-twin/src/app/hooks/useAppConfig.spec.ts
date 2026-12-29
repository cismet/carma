import { describe, expect, it, vi } from "vitest";

import type { LayerStackEntry } from "@carma-mapping/layers";

import { appendLayer, removeLayer } from "../store/slices/mapping";
import { applyAdditiveConfig } from "./useAppConfig";

const layer = (id: string) => ({ id, title: id, visible: true });
const group = (id: string, ...members: string[]) => ({
  type: "group",
  id,
  title: id,
  visible: true,
  layers: members.map(layer),
});
const apply = (incoming: unknown[], current: unknown[]) => {
  const dispatch = vi.fn();
  applyAdditiveConfig(
    { layers: incoming as LayerStackEntry[] },
    current as LayerStackEntry[],
    dispatch
  );
  return dispatch.mock.calls.map(([action]) => action);
};

describe("applyAdditiveConfig", () => {
  it("takes a shared member out of the group it already sits in", () => {
    const actions = apply([group("new", "a", "c")], [group("old", "a", "b")]);
    expect(actions[0]).toEqual(removeLayer("a"));
    expect(actions[1].type).toBe(appendLayer.type);
    expect(actions).toHaveLength(2);
  });

  it("skips a single layer that is already on the map inside a group", () => {
    expect(apply([layer("a")], [group("old", "a", "b")])).toEqual([]);
  });
});
