import { join } from "node:path";

import {
  countRenderedFeatures,
  getMapState,
  softwareTimeout,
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

/**
 * The default base map is the vector Stadtplan. The app prefixes every layer
 * of a background style with `bg-<background key>-`; the ids behind the prefix
 * come from the style on tiles.cismet.de and may change with it.
 */
const BACKGROUND_LAYER_PREFIX = "bg-stadtplan_vector-";
/** Vector overlay drawn on the default view. */
const SCHWEBEBAHN_LAYER =
  "custom:https://tiles.cismet.de/schwebebahn/default.style.json-schwebebahn-trasse";

const DEEP_LINK = { lat: 51.272538, lng: 7.2000334, zoom: 17 };
/** The hash zoom counts 256 px tiles, MapLibre 512 px tiles: one less. */
const DEEP_LINK_MAP_ZOOM = DEEP_LINK.zoom - 1;

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

/**
 * The replay specs draw in software (softwareChromeProject). A frame of the
 * vector Stadtplan at city zoom takes seconds that way, and a screenshot needs
 * at least two of them; Playwright's default of 5 s is not enough.
 */
const SCREENSHOT = { timeout: softwareTimeout(30_000) };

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

const backgroundLayerIds = (state: MapState) =>
  visibleLayerIds(state).filter((id) => id.startsWith(BACKGROUND_LAYER_PREFIX));

test.describe("geoportal replay: default view", () => {
  // waitForMapIdle waits up to 60 s; record runs hit the live services.
  test.describe.configure({ timeout: softwareTimeout(90_000) });

  test("start view draws a real map", async ({ context, page }) => {
    network = await useRecordedNetwork(context, {
      ...RECORDINGS,
      name: "default-view-start",
    });

    await page.goto("/");
    await waitForMapIdle(page);

    const state = await getMapState(page);
    const background = backgroundLayerIds(state);
    expect(background.length).toBeGreaterThan(0);
    expect(visibleLayerIds(state)).toContain(SCHWEBEBAHN_LAYER);
    // Both draw vector features; each has to bring its own onto the screen.
    expect(
      await countRenderedFeatures(page, { layers: background })
    ).toBeGreaterThan(0);
    expect(
      await countRenderedFeatures(page, { layers: [SCHWEBEBAHN_LAYER] })
    ).toBeGreaterThan(0);

    if (network.mode === "replay") {
      await expect(page).toHaveScreenshot("default-view.png", SCREENSHOT);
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
    const background = backgroundLayerIds(state);
    expect(background.length).toBeGreaterThan(0);
    expect(
      await countRenderedFeatures(page, { layers: background })
    ).toBeGreaterThan(0);

    if (network.mode === "replay") {
      await expect(page).toHaveScreenshot("deep-link.png", SCREENSHOT);
    }
  });
});
