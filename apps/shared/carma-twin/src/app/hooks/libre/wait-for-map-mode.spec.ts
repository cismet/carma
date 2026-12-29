import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import uiReducer, {
  setLibre3d,
  setLibre3dTransition,
} from "../../store/slices/ui";
import { MAP_MODE_PATIENCE_MS, waitForMapMode } from "./wait-for-map-mode";

const createStore = () => configureStore({ reducer: { ui: uiReducer } });

describe("waitForMapMode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers at once when the map is in the mode already", async () => {
    await expect(waitForMapMode(createStore(), "2d")).resolves.toBe(true);
  });

  it("waits for the end of the transition, not only for the mode", async () => {
    const store = createStore();
    const arrived = vi.fn();
    const waiting = waitForMapMode(store, "3d").then(arrived);

    store.dispatch(setLibre3dTransition(true));
    store.dispatch(setLibre3d(true));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(arrived).not.toHaveBeenCalled();

    store.dispatch(setLibre3dTransition(false));
    await waiting;
    expect(arrived).toHaveBeenCalledWith(true);
  });

  it("gives up on a switch that does not end", async () => {
    const store = createStore();
    const waiting = waitForMapMode(store, "3d");
    store.dispatch(setLibre3dTransition(true));
    store.dispatch(setLibre3d(true));
    await vi.advanceTimersByTimeAsync(MAP_MODE_PATIENCE_MS);
    await expect(waiting).resolves.toBe(false);
  });
});
