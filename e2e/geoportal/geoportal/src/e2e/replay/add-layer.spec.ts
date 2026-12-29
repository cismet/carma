import { writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  countRenderedFeatures,
  getMapState,
  softwareTimeout,
  useRecordedNetwork,
  waitForMapIdle,
  type RecordedNetwork,
} from "@carma-commons/e2e";
import { expect, test } from "@playwright/test";

import { addLayerFromCatalogue, CARD_PICTURES, KITA } from "./catalogue";

// Adds one layer through the layer catalogue, replayed from a recording
// (see ../../../README.md).

const PROJECT_DIR = join(__dirname, "..", "..", "..");
const RECORDINGS = {
  dir: join(PROJECT_DIR, "recordings"),
  manifestPath: join(PROJECT_DIR, "recordings.json"),
  abortUrls: CARD_PICTURES,
};

const VIEW = { lat: 51.2545, lng: 7.1495, zoom: 16 };
const VIEW_HASH = `#/?lat=${VIEW.lat}&lng=${VIEW.lng}&zoom=${VIEW.zoom}`;

const BACKGROUND_LAYER_PREFIX = "bg-stadtplan_vector-";
/** Topmost layer of the default view before anything is added. */
const SCHWEBEBAHN_LAYER =
  "custom:https://tiles.cismet.de/schwebebahn/default.style.json-schwebebahn-trasse";

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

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

test.describe("geoportal replay: add a layer", () => {
  test.describe.configure({ timeout: softwareTimeout(120_000) });

  test("a layer from the catalogue lands on the map", async ({
    context,
    page,
  }, testInfo) => {
    network = await useRecordedNetwork(context, {
      ...RECORDINGS,
      name: "add-layer",
    });

    await page.goto(`/${VIEW_HASH}`);
    await waitForMapIdle(page);
    const before = await getMapState(page);
    const beforeIds = new Set(before.layers.map((layer) => layer.id));

    const titles = await addLayerFromCatalogue(page, KITA);

    await waitForMapIdle(page);
    const after = await getMapState(page);
    const added = after.layers.filter((layer) => !beforeIds.has(layer.id));
    writeFileSync(
      testInfo.outputPath("add-layer-state.json"),
      JSON.stringify(
        {
          url: page.url(),
          titles,
          before: before.layers.map((layer) => layer.id),
          after: after.layers,
          added,
        },
        null,
        2
      )
    );

    // Only the entry's own layers are new, all of them visible.
    expect(added.length).toBeGreaterThan(0);
    for (const layer of added) {
      expect(layer.id.startsWith(KITA.layerPrefix), layer.id).toBe(true);
      expect(layer.visibility, layer.id).toBe("visible");
    }
    // A new layer goes on top: above the base map and the default overlay.
    const order = after.layers.map((layer) => layer.id);
    const firstAdded = order.indexOf(added[0].id);
    const lastBackground = order
      .map((id, index) => (id.startsWith(BACKGROUND_LAYER_PREFIX) ? index : -1))
      .reduce((a, b) => Math.max(a, b), -1);
    expect(lastBackground).toBeGreaterThanOrEqual(0);
    expect(firstAdded).toBeGreaterThan(lastBackground);
    expect(order).toContain(SCHWEBEBAHN_LAYER);
    expect(firstAdded).toBeGreaterThan(order.indexOf(SCHWEBEBAHN_LAYER));
    // Its data reached the screen.
    expect(
      await countRenderedFeatures(page, { layers: [KITA.iconLayer] })
    ).toBeGreaterThan(0);

    if (network.mode === "replay") {
      await expect(page).toHaveScreenshot("add-layer.png", SCREENSHOT);
    }
  });
});
