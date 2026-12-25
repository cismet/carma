import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Map as MaplibreMap } from "maplibre-gl";

import { waitForStillMap } from "./wait-for-still-map";

const fakeMap = (moving: boolean) => {
  const listeners = new Set<() => void>();
  const map = {
    isMoving: () => moving,
    on: (_type: string, listener: () => void) => listeners.add(listener),
    off: (_type: string, listener: () => void) => listeners.delete(listener),
  } as unknown as MaplibreMap;
  return { map, listeners };
};

describe("waitForStillMap", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves at once when the map stands", async () => {
    const { map, listeners } = fakeMap(false);
    await expect(waitForStillMap(map)).resolves.toBeUndefined();
    expect(listeners.size).toBe(0);
  });

  it("resolves when the flight ends", async () => {
    const { map, listeners } = fakeMap(true);
    const arrived = vi.fn();
    const waiting = waitForStillMap(map).then(arrived);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(arrived).not.toHaveBeenCalled();

    listeners.forEach((listener) => listener());
    await waiting;
    expect(arrived).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });

  it("gives up on a flight that never ends", async () => {
    const { map, listeners } = fakeMap(true);
    const waiting = waitForStillMap(map);
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(waiting).resolves.toBeUndefined();
    expect(listeners.size).toBe(0);
  });
});
