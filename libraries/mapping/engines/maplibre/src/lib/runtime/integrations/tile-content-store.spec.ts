import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTileContentStore, pruneTileContent } from "./tile-content-store";

/** the part of the Cache API the store uses, in insertion order like browsers */
class MemoryCache {
  entries = new Map<string, Response>();
  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url));
  }
  async match(key: string | Request) {
    return this.entries.get(typeof key === "string" ? key : key.url)?.clone();
  }
  async put(key: string, response: Response) {
    this.entries.delete(key);
    this.entries.set(key, response);
  }
  async delete(key: string | Request) {
    return this.entries.delete(typeof key === "string" ? key : key.url);
  }
}

const URL_A = "https://tiles.example/a.glb";
const HOUR = 3_600_000;
let cache: MemoryCache;

const download = (headers: Record<string, string> = {}, bytes = 8) =>
  new Response(new Uint8Array(bytes).fill(7), { headers });

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

const openStore = async (root: object, now = () => 1_000) => {
  const store = createTileContentStore({ now, refreshDelayMs: 0 });
  await store.initialize(root);
  return store;
};

const storeFile = async (root: object, response = download()) => {
  const store = await openStore(root);
  store.observe(URL_A, response);
  await response.arrayBuffer();
  await settle();
  store.dispose();
};

describe("tile content store", () => {
  beforeEach(() => {
    cache = new MemoryCache();
    vi.stubGlobal("caches", { open: async () => cache });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("answers the next page load with the stored file", async () => {
    await storeFile({ v: 1 });
    const next = await openStore({ v: 1 });
    const bytes = new Uint8Array(await (await next.read(URL_A))!.arrayBuffer());
    expect([...bytes]).toEqual(Array(8).fill(7));
  });

  it("keeps the bytes when the reader hands its buffer away", async () => {
    const store = await openStore({ v: 1 });
    const response = download();
    store.observe(URL_A, response);
    const body = await response.arrayBuffer();
    structuredClone(body, { transfer: [body] });
    await settle();
    expect((await (await store.read(URL_A))!.arrayBuffer()).byteLength).toBe(8);
  });

  it("never serves a file of another tileset version", async () => {
    await storeFile({ v: 1 });
    expect(await (await openStore({ v: 2 })).read(URL_A)).toBeNull();
  });

  it.each(["cache-control", "expires", "last-modified"])(
    "leaves a file with %s to the browser",
    async (header) => {
      await storeFile({ v: 1 }, download({ [header]: "x" }));
      expect(cache.entries.size).toBe(0);
    }
  );

  it("does not store an error answer", async () => {
    await storeFile({ v: 1 }, new Response("gone", { status: 404 }));
    expect(cache.entries.size).toBe(0);
  });

  it("uses an aged file and downloads it again for the next load", async () => {
    await storeFile({ v: 1 });
    const refetch = vi.fn(async () => download({}, 16));
    vi.stubGlobal("fetch", refetch);
    const next = await openStore({ v: 1 }, () => 1_000 + 2 * HOUR);
    expect((await (await next.read(URL_A))!.arrayBuffer()).byteLength).toBe(8);
    await settle();
    expect(refetch).toHaveBeenCalledTimes(1);
    expect((await (await next.read(URL_A))!.arrayBuffer()).byteLength).toBe(16);
  });

  it("does not ask the server for a fresh file", async () => {
    await storeFile({ v: 1 });
    const refetch = vi.fn();
    vi.stubGlobal("fetch", refetch);
    const next = await openStore({ v: 1 });
    await next.read(URL_A);
    await settle();
    expect(refetch).not.toHaveBeenCalled();
  });

  it("does not use a file older than a week", async () => {
    await storeFile({ v: 1 });
    const next = await openStore({ v: 1 }, () => 1_000 + 8 * 24 * HOUR);
    expect(await next.read(URL_A)).toBeNull();
  });

  it("rejects a read whose tile is no longer wanted", async () => {
    await storeFile({ v: 1 });
    const next = await openStore({ v: 1 });
    await expect(next.read(URL_A, AbortSignal.abort())).rejects.toThrow();
  });

  it("does nothing where the browser blocks storage", async () => {
    vi.stubGlobal("caches", {
      open: () => Promise.reject(new DOMException("denied", "SecurityError")),
    });
    const store = await openStore({ v: 1 });
    expect(await store.read(URL_A)).toBeNull();
  });

  it("drops old files, then the ones stored first over capacity", async () => {
    const put = (name: string, at: number, bytes: number) =>
      cache.put(
        `https://tiles.example/${name}.glb`,
        new Response("x", {
          headers: {
            "x-carma-stored-at": String(at),
            "x-carma-stored-bytes": String(bytes),
          },
        })
      );
    await put("expired", 1, 10);
    await put("first", 100, 60);
    await put("second", 200, 60);
    await put("third", 300, 30);
    await pruneTileContent(cache as unknown as Cache, 100, 50);
    expect([...cache.entries.keys()]).toEqual([
      "https://tiles.example/second.glb",
      "https://tiles.example/third.glb",
    ]);
  });
});
