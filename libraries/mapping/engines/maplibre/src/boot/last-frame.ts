/**
 * Keeps a picture of the map as the user last saw it, per view, so that a
 * reload shows it at once (`first-paint.ts`) while the real map is built up
 * again behind it.
 */
import type maplibregl from "maplibre-gl";
import { pictureUrl, routeOfHash } from "./first-paint";
import {
  createSteadyCheck,
  frameDifference,
  sampleFrame,
  type FrameSample,
} from "./frame-compare";

export interface KeepLastFrameOptions {
  /** the store `showFirstPaint` reads, see `FirstPaintOptions` */
  cacheName: string;
  /** what the page shows behind a transparent canvas */
  backgroundColor?: string;
  skipRoutes?: string[];
  /** the page was opened with this hash; its picture is the untouched start view */
  startHash?: string;
}

/** a map that has drawn nothing new for this long shows its complete view */
const QUIET_MS = 600;
/** one that never rests (moving vehicles) has to look the same for this long */
const STEADY_MS = 800;
/** how often such a map is looked at until it stands still, and after that */
const SAMPLE_INTERVAL_MS = 500;
const STEADY_SAMPLE_INTERVAL_MS = 5000;
/** how often its picture is replaced although only the vehicles have moved */
const ANIMATED_INTERVAL_MS = 30_000;
/** share of changed pixels from which it is more than the vehicles */
const CHANGED = 0.01;
/** pictures kept; a full screen one takes about 1 to 3 MB */
const MAX_PICTURES = 8;
const JPEG_QUALITY = 0.92;
/** below this share of changed pixels the stored picture is still right */
const SAME_PICTURE = 0.001;

const coversViewport = (canvas: HTMLCanvasElement) => {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  return (
    Math.abs(left) < 1 &&
    Math.abs(top) < 1 &&
    Math.abs(width - window.innerWidth) < 1 &&
    Math.abs(height - window.innerHeight) < 1
  );
};

const store = async (cacheName: string, urls: string[], blob: Blob) => {
  const cache = await window.caches.open(cacheName);
  for (const url of urls) {
    // put keeps the position of an existing entry; the oldest go first
    await cache.delete(url);
    await cache.put(url, new Response(blob));
  }
  const keys = await cache.keys();
  await Promise.all(
    keys
      .slice(0, Math.max(0, keys.length - MAX_PICTURES))
      .map((request) => cache.delete(request))
  );
};

export const keepLastFrame = (
  map: maplibregl.Map,
  options: KeepLastFrameOptions
): void => {
  if (typeof window === "undefined" || !("caches" in window)) return;
  const picture = document.createElement("canvas");
  const steady = createSteadyCheck(STEADY_MS);
  let quietTimer: number | undefined;
  let capturing = false;
  let removed = false;
  let userMoved = false;
  let last: { url: string; sample: FrameSample; at: number } | undefined;
  let sampledAt = -Infinity;
  let sampleInterval = SAMPLE_INTERVAL_MS;
  let sampledUrl = "";

  const isPicturable = () =>
    !removed &&
    !capturing &&
    document.visibilityState === "visible" &&
    !map.isMoving() &&
    !options.skipRoutes?.includes(routeOfHash()) &&
    coversViewport(map.getCanvas());

  /** only while a frame is being drawn: the drawing buffer is gone after it */
  const takePicture = (url: string, sample: FrameSample) => {
    const canvas = map.getCanvas();
    picture.width = canvas.width;
    picture.height = canvas.height;
    const context = picture.getContext("2d");
    if (!context) return;
    context.fillStyle = options.backgroundColor || "#fff";
    context.fillRect(0, 0, picture.width, picture.height);
    context.drawImage(canvas, 0, 0);
    last = { url, sample, at: performance.now() };
    const urls = [url];
    // a link without a view opens the same start view the next time
    if (options.startHash !== undefined && !userMoved) {
      const startUrl = pictureUrl(options.startHash);
      if (startUrl !== url) urls.unshift(startUrl);
    }
    capturing = true;
    picture.toBlob(
      (blob) => {
        capturing = false;
        // give the copy's memory back, it is as large as the screen
        picture.width = 0;
        picture.height = 0;
        if (!blob) return;
        store(options.cacheName, urls, blob).then(
          () => performance.mark("carma:last-frame:stored"),
          // storage full or blocked: the next start has no picture
          () => undefined
        );
      },
      "image/jpeg",
      JPEG_QUALITY
    );
  };

  const captureQuietMap = () => {
    if (!map.loaded() || !isPicturable()) return;
    map.once("render", () => {
      if (!isPicturable()) return;
      const url = pictureUrl();
      const sample = sampleFrame(map.getCanvas(), options.backgroundColor);
      if (!sample) return;
      const unchanged =
        last?.url === url &&
        frameDifference(last.sample, sample) < SAME_PICTURE;
      if (!unchanged) takePicture(url, sample);
    });
    map.triggerRepaint();
  };

  const captureBusyMap = () => {
    const now = performance.now();
    const url = pictureUrl();
    if (url !== sampledUrl) {
      sampledUrl = url;
      sampleInterval = SAMPLE_INTERVAL_MS;
      steady.reset();
    }
    if (now - sampledAt < sampleInterval || !isPicturable()) return;
    sampledAt = now;
    const sample = sampleFrame(map.getCanvas(), options.backgroundColor);
    if (!sample) return;
    const complete = steady.isSteady(sample, now) && map.loaded();
    sampleInterval = complete ? STEADY_SAMPLE_INTERVAL_MS : SAMPLE_INTERVAL_MS;
    if (!complete) return;
    if (
      last?.url !== url ||
      now - last.at > ANIMATED_INTERVAL_MS ||
      frameDifference(last.sample, sample) > CHANGED
    )
      takePicture(url, sample);
  };

  const onRender = () => {
    window.clearTimeout(quietTimer);
    quietTimer = window.setTimeout(captureQuietMap, QUIET_MS);
    captureBusyMap();
  };
  const onMoveStart = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) userMoved = true;
  };
  map.on("render", onRender);
  map.on("movestart", onMoveStart);
  map.once("remove", () => {
    removed = true;
    window.clearTimeout(quietTimer);
  });
};
