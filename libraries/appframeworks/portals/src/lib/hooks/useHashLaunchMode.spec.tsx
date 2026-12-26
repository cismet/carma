// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HASH_LAUNCH_MODE } from "@carma-commons/utils";

const hashStateMock = vi.hoisted(() => ({
  updateHashState: vi.fn(),
}));

vi.mock("@carma-providers/hash-state", () => ({
  useHashState: () => hashStateMock,
}));

import { useHashLaunchMode } from "./useHashLaunchMode";

const setHash = (query: string) => {
  window.history.replaceState({}, "", `#/geoportal${query ? `?${query}` : ""}`);
};

describe("useHashLaunchMode", () => {
  beforeEach(() => {
    hashStateMock.updateHashState.mockReset();
  });

  afterEach(() => {
    window.history.replaceState({}, "", "#/geoportal");
  });

  it("launches 3d from scene hash params without writing launch flags", async () => {
    setHash("lat=51&lng=7&h=190&p=45&b=60");
    const onLaunch3d = vi.fn();

    renderHook(() => useHashLaunchMode({ onLaunch3d }));

    await waitFor(() => {
      expect(onLaunch3d).toHaveBeenCalledTimes(1);
    });

    expect(hashStateMock.updateHashState).not.toHaveBeenCalled();
  });

  it("does not launch 3d from a 2d link", async () => {
    setHash("lat=51&lng=7&2d=1");
    const onLaunch3d = vi.fn();

    renderHook(() => useHashLaunchMode({ onLaunch3d }));

    await waitFor(() => {
      expect(hashStateMock.updateHashState).toHaveBeenCalled();
    });

    expect(onLaunch3d).not.toHaveBeenCalled();
  });

  it("clears explicit launch flags after consuming them", async () => {
    setHash("lat=51&lng=7&3d=1");
    const onLaunch3d = vi.fn();

    renderHook(() => useHashLaunchMode({ onLaunch3d }));

    await waitFor(() => {
      expect(onLaunch3d).toHaveBeenCalledTimes(1);
    });

    expect(hashStateMock.updateHashState).toHaveBeenCalledWith(
      {
        "2d": undefined,
        "3d": undefined,
        is2d: undefined,
        is3d: undefined,
      },
      {
        label: "hash-launch-mode:clear",
        replace: true,
      }
    );
  });

  it("uses the configured default mode without writing when no launch flag exists", async () => {
    setHash("");
    const onLaunch3d = vi.fn();

    renderHook(() =>
      useHashLaunchMode({ defaultMode: HASH_LAUNCH_MODE.THREE_D, onLaunch3d })
    );

    await waitFor(() => {
      expect(onLaunch3d).toHaveBeenCalledTimes(1);
    });

    expect(hashStateMock.updateHashState).not.toHaveBeenCalled();
  });
});
