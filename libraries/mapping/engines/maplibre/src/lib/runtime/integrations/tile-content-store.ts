/**
 * Keeps downloaded tile files across page loads, for servers that send them
 * without any cache header. The browser downloads such a file again with every
 * load, for a 3D view that is 50 MB and the whole scene. A file with
 * `cache-control`, `expires` or `last-modified` is left to the browser: once
 * the server sends headers this store holds nothing of it.
 *
 * Every entry belongs to one revision of the tileset, the hash of its root
 * JSON, which the hierarchy worker loads anew each time. Files of two tileset
 * versions never meet in one scene.
 */
const CACHE_NAME = "carma.tileContent";
const REVISION_PARAM = "carma-tileset-revision";
const STORED_AT = "x-carma-stored-at";
const STORED_BYTES = "x-carma-stored-bytes";

const CONTENT_URL = /\.(?:glb|b3dm|i3dm|pnts|cmpt)(?:[?#]|$)/i;
const CACHE_HEADERS = ["cache-control", "expires", "last-modified"];

export interface TileContentStoreOptions {
  /** the file is used without asking the server up to this age */
  freshMs?: number;
  /** up to this age it is used and downloaded again for the next load */
  staleMs?: number;
  /** all tilesets together; the files stored longest ago go first */
  capacityBytes?: number;
  /** how long after its use an aged file is downloaded again */
  refreshDelayMs?: number;
  now?: () => number;
}

export interface TileContentStore {
  /** Opens the entries of one tileset version. Never rejects. */
  initialize: (rootDocument: object) => Promise<void>;
  /** The stored file, or null when it has to be downloaded. */
  read: (url: string, signal?: AbortSignal | null) => Promise<Response | null>;
  /** Stores the file once its reader has taken the body. */
  observe: (url: string, response: Response) => void;
  dispose: () => void;
}

const HOUR_MS = 3_600_000;

const sha256 = async (text: string): Promise<string> =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
    ),
    (byte) => byte.toString(16).padStart(2, "0")
  ).join("");

const isStorable = (url: string, response: Response): boolean =>
  response.status === 200 &&
  CONTENT_URL.test(url) &&
  CACHE_HEADERS.every((name) => !response.headers.has(name));

/** Drops what is too old, then the files stored longest ago over capacity. */
export const pruneTileContent = async (
  cache: Cache,
  capacityBytes: number,
  oldestAllowed: number
): Promise<void> => {
  const entries: { request: Request; at: number; bytes: number }[] = [];
  for (const request of await cache.keys()) {
    const headers = (await cache.match(request))?.headers;
    entries.push({
      request,
      at: Number(headers?.get(STORED_AT)),
      bytes: Number(headers?.get(STORED_BYTES)),
    });
  }
  entries.sort((first, second) => second.at - first.at);
  let total = 0;
  for (const { request, at, bytes } of entries) {
    total += bytes;
    if (at < oldestAllowed || total > capacityBytes)
      await cache.delete(request);
  }
};

export const createTileContentStore = ({
  freshMs = HOUR_MS,
  staleMs = 7 * 24 * HOUR_MS,
  capacityBytes = 384 * 1024 ** 2,
  refreshDelayMs = 20_000,
  now = Date.now,
}: TileContentStoreOptions = {}): TileContentStore => {
  let cache: Cache | null = null;
  let revision = "";
  let disposed = false;
  let pruneTimer: ReturnType<typeof setTimeout> | undefined;
  const known = new Set<string>();
  const refreshes = new Map<string, ReturnType<typeof setTimeout>>();

  const keyOf = (url: string): string => {
    const key = new URL(url);
    key.hash = "";
    key.searchParams.set(REVISION_PARAM, revision);
    return key.href;
  };

  const schedulePrune = () => {
    clearTimeout(pruneTimer);
    pruneTimer = setTimeout(() => {
      if (cache)
        void pruneTileContent(cache, capacityBytes, now() - staleMs).catch(
          () => {}
        );
    }, 5_000);
  };

  const store = async (url: string, body: ArrayBuffer, type: string | null) => {
    if (!cache || disposed || body.byteLength === 0) return;
    const key = keyOf(url);
    // The Response copies the bytes here, before the caller can hand the
    // buffer to a worker.
    const entry = new Response(body, {
      headers: {
        ...(type ? { "content-type": type } : {}),
        "content-length": String(body.byteLength),
        [STORED_AT]: String(now()),
        [STORED_BYTES]: String(body.byteLength),
      },
    });
    try {
      await cache.put(key, entry);
      known.add(key);
      schedulePrune();
    } catch {
      // Quota reached or storage taken away: the next load downloads it again.
    }
  };

  const refreshLater = (url: string) => {
    if (refreshes.has(url)) return;
    refreshes.set(
      url,
      setTimeout(() => {
        if (disposed) return;
        void fetch(url, { priority: "low" } as RequestInit)
          .then(async (response) => {
            if (isStorable(url, response))
              await store(
                url,
                await response.arrayBuffer(),
                response.headers.get("content-type")
              );
          })
          .catch(() => {});
      }, refreshDelayMs)
    );
  };

  return {
    async initialize(rootDocument) {
      if (typeof caches === "undefined" || disposed) return;
      try {
        const nextRevision = await sha256(JSON.stringify(rootDocument));
        const opened = await caches.open(CACHE_NAME);
        const keys = await opened.keys();
        known.clear();
        for (const { url } of keys)
          if (new URL(url).searchParams.get(REVISION_PARAM) === nextRevision)
            known.add(url);
        revision = nextRevision;
        cache = opened;
      } catch {
        cache = null;
      }
    },

    async read(url, signal) {
      if (!cache || disposed || !CONTENT_URL.test(url)) return null;
      const key = keyOf(url);
      if (!known.has(key)) return null;
      let response: Response | undefined;
      try {
        response = await cache.match(key);
      } catch {
        return null;
      }
      signal?.throwIfAborted();
      const age = now() - Number(response?.headers.get(STORED_AT));
      if (!response || !(age <= staleMs)) {
        known.delete(key);
        return null;
      }
      if (age > freshMs) refreshLater(url);
      return response;
    },

    observe(url, response) {
      if (!cache || disposed || !isStorable(url, response)) return;
      const arrayBuffer = response.arrayBuffer.bind(response);
      const type = response.headers.get("content-type");
      response.arrayBuffer = async () => {
        const body = await arrayBuffer();
        void store(url, body, type);
        return body;
      };
    },

    dispose() {
      disposed = true;
      clearTimeout(pruneTimer);
      for (const timer of refreshes.values()) clearTimeout(timer);
      refreshes.clear();
    },
  };
};
