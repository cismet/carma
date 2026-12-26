import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Item } from "@carma-mapping/layers";

import { waitForCatalogItem } from "./wait-for-catalog-item";

const item = { id: "a" } as Item;

describe("waitForCatalogItem", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers at once when the catalog has the item", async () => {
    await expect(
      waitForCatalogItem(
        () => item,
        () => true
      )
    ).resolves.toBe(item);
  });

  it("answers at once when nothing is loading", async () => {
    await expect(
      waitForCatalogItem(
        () => undefined,
        () => false
      )
    ).resolves.toBeUndefined();
  });

  it("waits for a catalog that is still loading", async () => {
    let found: Item | undefined;
    let loading = true;
    const result = waitForCatalogItem(
      () => found,
      () => loading
    );
    await vi.advanceTimersByTimeAsync(3_000);
    loading = false;
    await vi.advanceTimersByTimeAsync(500);
    found = item;
    await vi.advanceTimersByTimeAsync(100);
    await expect(result).resolves.toBe(item);
  });

  it("gives up shortly after loading ended without the item", async () => {
    let loading = true;
    const settled = vi.fn();
    void waitForCatalogItem(
      () => undefined,
      () => loading
    ).then(settled);
    await vi.advanceTimersByTimeAsync(2_000);
    loading = false;
    await vi.advanceTimersByTimeAsync(500);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(700);
    expect(settled).toHaveBeenCalledWith(undefined);
  });

  it("gives up after ten seconds when a service never answers", async () => {
    const settled = vi.fn();
    void waitForCatalogItem(
      () => undefined,
      () => true
    ).then(settled);
    await vi.advanceTimersByTimeAsync(9_800);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(settled).toHaveBeenCalledWith(undefined);
  });
});
