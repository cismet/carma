// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TILES_CACHE_CEILING_BYTES } from "../../core/tile-cache-policy";
import {
  UNFOCUSED_TRIM_DELAY_MS,
  isTilesWindowTrimmed,
  joinTilesWindowPool,
  leaveTilesWindowPool,
  resolveTilesWindowShare,
  tilesWindowCachedBytes,
} from "./three-tiles-window-pool";

const GIB = 1024 ** 3;
const BUDGET = 3 * GIB;

const member = (bytes: number, priority?: number) => {
  const state = { bytes };
  return {
    state,
    member: {
      cachedBytes: () => state.bytes,
      refresh: vi.fn(),
      ...(priority === undefined ? {} : { priority: () => priority }),
    },
  };
};

let owners: object[] = [];
const join = (bytes: number, priority?: number) => {
  const owner = {};
  const subject = member(bytes, priority);
  joinTilesWindowPool(owner, subject.member);
  owners.push(owner);
  return { owner, ...subject };
};

let hasFocus = true;
beforeEach(() => {
  vi.useFakeTimers();
  hasFocus = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => hasFocus);
});
afterEach(() => {
  for (const owner of owners) leaveTilesWindowPool(owner);
  owners = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("window tile pool", () => {
  it("gives each tileset what the others do not hold, at least its guarantee", () => {
    const mesh = join(2 * GIB);
    const trees = join(100 * 1024 ** 2);
    expect(tilesWindowCachedBytes()).toBe(2 * GIB + 100 * 1024 ** 2);
    // Equal priorities: each is guaranteed half, more than the 1 GiB left.
    expect(resolveTilesWindowShare(trees.owner, BUDGET)).toBe(BUDGET / 2);
    expect(resolveTilesWindowShare(mesh.owner, BUDGET)).toBe(
      BUDGET - 100 * 1024 ** 2
    );
    mesh.state.bytes = 4 * GIB;
    expect(resolveTilesWindowShare(trees.owner, BUDGET)).toBe(BUDGET / 2);
  });

  it("keeps the floor for a tileset of negligible priority", () => {
    join(4 * GIB);
    const trees = join(0, 1e-9);
    expect(resolveTilesWindowShare(trees.owner, BUDGET)).toBe(
      TILES_CACHE_CEILING_BYTES.floor
    );
  });

  it("guarantees a later tileset its weighted part next to a full one", () => {
    const city = join(2.5 * GIB);
    const surroundings = join(0.6 * GIB, 0.5);
    // Joining asks the tileset already in the window to re-read its share.
    expect(city.member.refresh).toHaveBeenCalledTimes(1);
    expect(resolveTilesWindowShare(surroundings.owner, BUDGET)).toBe(GIB);
    // The city keeps its two thirds once the surroundings claimed theirs.
    surroundings.state.bytes = GIB;
    expect(resolveTilesWindowShare(city.owner, BUDGET)).toBe(2 * GIB);
    // With the surroundings small, the city may use the rest.
    surroundings.state.bytes = 0.25 * GIB;
    expect(resolveTilesWindowShare(city.owner, BUDGET)).toBe(2.75 * GIB);
  });

  it("returns a leaving tileset's bytes to the others", () => {
    const mesh = join(2 * GIB);
    const trees = join(0);
    expect(joinTilesWindowPool(mesh.owner, mesh.member)).toBe(false);
    leaveTilesWindowPool(mesh.owner);
    expect(trees.member.refresh).toHaveBeenCalledTimes(1);
    expect(resolveTilesWindowShare(trees.owner, BUDGET)).toBe(BUDGET);
  });

  it("trims a window that stays unfocused and restores it on focus", () => {
    const mesh = join(GIB);
    hasFocus = false;
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(UNFOCUSED_TRIM_DELAY_MS - 1);
    expect(isTilesWindowTrimmed()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(isTilesWindowTrimmed()).toBe(true);
    expect(mesh.member.refresh).toHaveBeenCalledTimes(1);

    hasFocus = true;
    window.dispatchEvent(new Event("focus"));
    expect(isTilesWindowTrimmed()).toBe(false);
    expect(mesh.member.refresh).toHaveBeenCalledTimes(2);
  });

  it("does not trim when focus only moved into a frame of the page", () => {
    const mesh = join(GIB);
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(UNFOCUSED_TRIM_DELAY_MS);
    expect(isTilesWindowTrimmed()).toBe(false);
    expect(mesh.member.refresh).not.toHaveBeenCalled();
  });

  it("forgets the trim once the last tileset left", () => {
    const mesh = join(GIB);
    hasFocus = false;
    window.dispatchEvent(new Event("blur"));
    vi.advanceTimersByTime(UNFOCUSED_TRIM_DELAY_MS);
    expect(isTilesWindowTrimmed()).toBe(true);
    leaveTilesWindowPool(mesh.owner);
    owners = [];
    expect(isTilesWindowTrimmed()).toBe(false);
  });
});
