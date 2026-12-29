import { writeFileSync } from "node:fs";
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
import { expect, test, type Page } from "@playwright/test";

import { addLayerFromCatalogue, CARD_PICTURES, KITA } from "./catalogue";

// A share link made in one browser restores camera and layers in another,
// both replayed from recordings (see ../../../README.md). "Link kopieren"
// stores the layer config on the cismet shortener and puts its key into the
// link; the recording holds that key.

const PROJECT_DIR = join(__dirname, "..", "..", "..");
const RECORDINGS = {
  dir: join(PROJECT_DIR, "recordings"),
  manifestPath: join(PROJECT_DIR, "recordings.json"),
  abortUrls: CARD_PICTURES,
};

const START_HASH = "#/?lat=51.2545&lng=7.1495&zoom=16";
/** Where the camera is moved before sharing (MapLibre zoom). */
const MOVED = { lat: 51.258, lng: 7.144, zoom: 15.5 };

const VIEWPORT = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
};
test.use(VIEWPORT);

const SCREENSHOT = { timeout: softwareTimeout(30_000) };

let networks: RecordedNetwork[] = [];

test.beforeEach(() => {
  networks = [];
});

test.afterEach(() => {
  const missing = networks.flatMap((network) => network.unmatched());
  expect(
    missing,
    `Requests without a recording (aborted, not sent):\n${missing.join("\n")}`
  ).toEqual([]);
});

type WindowWithCopies = Window & { __copiedTexts?: string[] };

/** Keeps every text the page writes to the clipboard. */
async function captureClipboard(page: Page) {
  await page.addInitScript(() => {
    const host = window as WindowWithCopies;
    host.__copiedTexts = [];
    const clipboard = navigator.clipboard;
    const original = clipboard?.writeText?.bind(clipboard);
    if (!clipboard) return;
    clipboard.writeText = async (text: string) => {
      host.__copiedTexts?.push(text);
      // A headless page may not get the real clipboard; the copy is enough.
      await original?.(text).catch(() => undefined);
    };
  });
}

const kitaLayers = (layers: MapState["layers"]) =>
  layers.filter((layer) => layer.id.startsWith(KITA.layerPrefix));

test.describe("geoportal replay: share link", () => {
  test.describe.configure({ timeout: softwareTimeout(150_000) });

  test("a shared link restores camera and layers", async ({
    browser,
    context,
    page,
  }, testInfo) => {
    networks.push(
      await useRecordedNetwork(context, {
        ...RECORDINGS,
        name: "share-link-source",
      })
    );
    await captureClipboard(page);

    await page.goto(`/${START_HASH}`);
    await waitForMapIdle(page);
    await addLayerFromCatalogue(page, KITA);
    await page.evaluate((view) => {
      const map = (
        window as unknown as {
          __carmaMap: {
            jumpTo(options: { center: [number, number]; zoom: number }): void;
          };
        }
      ).__carmaMap;
      map.jumpTo({ center: [view.lng, view.lat], zoom: view.zoom });
    }, MOVED);
    await waitForMapIdle(page);
    // The share link takes the camera from the hash, which follows the map.
    await expect(page).toHaveURL(new RegExp(`lat=${MOVED.lat}`));

    await page.getByTestId("teilen-btn").click();
    await page.getByRole("button", { name: "Link kopieren" }).click();
    await expect(
      page.getByText("Link wurde in die Zwischenablage kopiert.")
    ).toBeVisible();
    const copied = await page.evaluate(
      () => (window as WindowWithCopies).__copiedTexts ?? []
    );
    expect(copied).toHaveLength(1);
    const link = copied[0];
    expect(link).toMatch(/[?&]config=[^&]+/);

    // A second browser without any stored state opens the link.
    const target = await browser.newContext(VIEWPORT);
    try {
      networks.push(
        await useRecordedNetwork(target, {
          ...RECORDINGS,
          name: "share-link-target",
        })
      );
      const opened = await target.newPage();
      await opened.goto(link);
      await waitForMapIdle(opened);

      const state = await getMapState(opened);
      writeFileSync(
        testInfo.outputPath("share-link-state.json"),
        JSON.stringify({ link, url: opened.url(), state }, null, 2)
      );

      expect(state.center.lat).toBeCloseTo(MOVED.lat, 4);
      expect(state.center.lng).toBeCloseTo(MOVED.lng, 4);
      expect(state.zoom).toBeCloseTo(MOVED.zoom, 1);
      const restored = kitaLayers(state.layers);
      expect(restored.length).toBeGreaterThan(0);
      for (const layer of restored) {
        expect(layer.visibility, layer.id).toBe("visible");
      }
      expect(
        await countRenderedFeatures(opened, { layers: [KITA.iconLayer] })
      ).toBeGreaterThan(0);

      if (networks[1].mode === "replay") {
        await expect(opened).toHaveScreenshot("share-link.png", SCREENSHOT);
      }
    } finally {
      // Closing writes the recording in record mode.
      await target.close();
    }
  });
});
