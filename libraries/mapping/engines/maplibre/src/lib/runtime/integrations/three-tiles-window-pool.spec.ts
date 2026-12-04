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

const member = (bytes: number) => {
  const state = { bytes };
  return {
    state,
    member: { cachedBytes: () => state.bytes, refresh: vi.fn() },
  };
};

let owners: object[] = [];
const join = (bytes: number) => {
  const owner = {};
  const subject = member(bytes);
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
  it("gives each tileset what the others do not hold", () => {
    const mesh = join(2 * GIB);
    const trees = join(100 * 1024 ** 2);
    expect(tilesWindowCachedBytes()).toBe(2 * GIB + 100 * 1024 ** 2);
    expect(resolveTilesWindowShare(trees.owner, BUDGET)).toBe(GIB);
    expect(resolveTilesWindowShare(mesh.owner, BUDGET)).toBe(
      BUDGET - 100 * 1024 ** 2
    );
    mesh.state.bytes = 4 * GIB;
    expect(resolveTilesWindowShare(trees.owner, BUDGET)).toBe(
      TILES_CACHE_CEILING_BYTES.floor
    );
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
