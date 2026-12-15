import type maplibregl from "maplibre-gl";

/**
 * User Timing marks for the startup of a map, readable from the devtools
 * performance panel or `performance.getEntriesByType("mark")`:
 *
 * - `carma:map:constructed` the MapLibre instance exists
 * - `carma:map:style-load` its first style is loaded
 * - `carma:map:first-tile` the first frame after a tile of any source arrived,
 *   the moment the user first sees map content instead of an empty canvas
 * - `carma:map:first-idle` the first idle with at least one source: every tile
 *   of the initial view is loaded and drawn
 *
 * Only the first map of the page records them; previews and minimaps that
 * come later would otherwise overwrite the startup numbers.
 */
let recorded = false;

const FIRST_IDLE_MARK = "carma:map:first-idle";

export const markStartupTimings = (map: maplibregl.Map) => {
  if (recorded || typeof performance?.mark !== "function") return;
  recorded = true;
  performance.mark("carma:map:constructed");

  map.once("style.load", () => performance.mark("carma:map:style-load"));

  const onData = (e: maplibregl.MapDataEvent) => {
    if (e.dataType !== "source" || !("tile" in e) || !e.tile) return;
    map.off("data", onData);
    map.once("render", () => performance.mark("carma:map:first-tile"));
  };
  map.on("data", onData);

  const onIdle = () => {
    const sources = map.getStyle()?.sources ?? {};
    if (Object.keys(sources).length === 0) return;
    map.off("idle", onIdle);
    performance.mark(FIRST_IDLE_MARK);
  };
  map.on("idle", onIdle);
};

/**
 * Resolves once the first map of the page has drawn its initial view
 * (`carma:map:first-idle`), or after `timeoutMs` if that never happens.
 * Lets startup work that is not needed for the first view (search data,
 * catalog extras) wait until the map tiles no longer compete for bandwidth.
 */
export const whenFirstMapIdle = (timeoutMs: number): Promise<void> =>
  new Promise((resolve) => {
    if (
      typeof performance?.getEntriesByName !== "function" ||
      typeof PerformanceObserver === "undefined" ||
      performance.getEntriesByName(FIRST_IDLE_MARK, "mark").length > 0
    ) {
      resolve();
      return;
    }
    const observer = new PerformanceObserver((list) => {
      if (list.getEntriesByName(FIRST_IDLE_MARK).length > 0) done();
    });
    const timer = setTimeout(() => done(), timeoutMs);
    function done() {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    }
    observer.observe({ type: "mark" });
  });
