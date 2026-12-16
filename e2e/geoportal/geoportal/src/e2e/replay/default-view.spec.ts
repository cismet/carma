import { join } from "node:path";

import {
  countRenderedFeatures,
  getMapState,
  useRecordedNetwork,
  waitForMapIdle,
  type MapState,
  type RecordedNetwork,
} from "@carma-commons/e2e";
import { expect, test } from "@playwright/test";

// Network comes from recordings (see ../../../README.md). Map state comes from
// window.__carmaMap, which LibreMap sets on the dev server.

const PROJECT_DIR = join(__dirname, "..", "..", "..");
const RECORDINGS = {
  dir: join(PROJECT_DIR, "recordings"),
  manifestPath: join(PROJECT_DIR, "recordings.json"),
};

/** Raster layer of the default base map (Stadtplan, metropoleruhr WMTS). */
const BACKGROUND_LAYER = "amtlich";
/** Vector overlay drawn on the default view; source of the rendered features. */
const SCHWEBEBAHN_LAYER =
  "custom:https://tiles.cismet.de/schwebebahn/default.style.json-schwebebahn-trasse";

const DEEP_LINK = { lat: 51.272538, lng: 7.2000334, zoom: 17 };
/** The hash zoom counts 256 px tiles, MapLibre 512 px tiles: one less. */
const DEEP_LINK_MAP_ZOOM = DEEP_LINK.zoom - 1;

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

let network: RecordedNetwork | undefined;

test.beforeEach(() => {
  network = undefined;
});

test.afterEach(() => {
  const missing = network?.unmatched() ?? [];
  expect(
    missing,
    `Requests without a recording (aborted, not sent):\n${missing.join("\n")}`
  ).toEqual([]);
});

const visibleLayerIds = (state: MapState) =>
  state.layers.filter((l) => l.visibility === "visible").map((l) => l.id);

test.describe("geoportal replay: default view", () => {
  // waitForMapIdle waits up to 60 s; record runs hit the live services.
  test.describe.configure({ timeout: 90_000 });

  test("start view draws a real map", async ({ context, page }) => {
    network = await useRecordedNetwork(context, {
      ...RECORDINGS,
      name: "default-view-start",
    });

    await page.goto("/");
    await waitForMapIdle(page);

    const state = await getMapState(page);
    expect(visibleLayerIds(state)).toEqual(
      expect.arrayContaining([BACKGROUND_LAYER, SCHWEBEBAHN_LAYER])
    );
    expect(await countRenderedFeatures(page)).toBeGreaterThan(0);

    if (network.mode === "replay") {
      await expect(page).toHaveScreenshot("default-view.png");
    }
  });

  test("deep link restores the camera", async ({ context, page }) => {
    network = await useRecordedNetwork(context, {
      ...RECORDINGS,
      name: "default-view-deeplink",
    });

    await page.goto(
      `/#/?lat=${DEEP_LINK.lat}&lng=${DEEP_LINK.lng}&zoom=${DEEP_LINK.zoom}`
    );
    await waitForMapIdle(page);

    const state = await getMapState(page);
    expect(state.center.lat).toBeCloseTo(DEEP_LINK.lat, 5);
    expect(state.center.lng).toBeCloseTo(DEEP_LINK.lng, 5);
    expect(state.zoom).toBeCloseTo(DEEP_LINK_MAP_ZOOM, 2);
    expect(visibleLayerIds(state)).toContain(BACKGROUND_LAYER);

    if (network.mode === "replay") {
      await expect(page).toHaveScreenshot("deep-link.png");
    }
  });
});
