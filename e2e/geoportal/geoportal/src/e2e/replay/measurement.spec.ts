import { writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  softwareTimeout,
  useRecordedNetwork,
  waitForMapIdle,
  type RecordedNetwork,
} from "@carma-commons/e2e";
import { expect, test, type Page } from "@playwright/test";

// Measures a line on the MapLibre map, replayed from a recording
// (see ../../../README.md). Replaces the old Leaflet measurement specs.

const PROJECT_DIR = join(__dirname, "..", "..", "..");
const RECORDINGS = {
  dir: join(PROJECT_DIR, "recordings"),
  manifestPath: join(PROJECT_DIR, "recordings.json"),
};

const VIEW = { lat: 51.2545, lng: 7.1495, zoom: 17 };
const VIEW_HASH = `#/?lat=${VIEW.lat}&lng=${VIEW.lng}&zoom=${VIEW.zoom}`;

/** Click points as offsets from the map canvas center, in CSS pixels. */
const CLICKS = [
  { dx: -220, dy: 90 },
  { dx: 60, dy: 30 },
  { dx: 180, dy: -60 },
];

/** Label layers of `@carma-mapping/measurements` (labels.ts). */
const LABEL_LAYERS = [
  "carma-measurements-labels-symbols",
  "carma-measurements-labels-rotated-symbols",
];

/** Snapping is on in the geoportal, so a vertex may move a little. */
const LENGTH_TOLERANCE = 0.03;

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

const SCREENSHOT = { timeout: softwareTimeout(30_000) };

type LngLat = { lng: number; lat: number };
type ClickPoint = { x: number; y: number; lngLat: LngLat };

type MapForMeasure = {
  getCanvas(): HTMLCanvasElement;
  unproject(point: [number, number]): LngLat;
  getLayer(id: string): unknown;
  queryRenderedFeatures(options: {
    layers: string[];
  }): { properties: Record<string, unknown> | null }[];
};
type WindowWithMap = { __carmaMap?: MapForMeasure };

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

/** Page coordinates and map position for each click offset. */
async function clickPoints(page: Page): Promise<ClickPoint[]> {
  return page.evaluate((offsets) => {
    const map = (window as unknown as WindowWithMap).__carmaMap;
    if (!map) throw new Error("window.__carmaMap is not set");
    const rect = map.getCanvas().getBoundingClientRect();
    return offsets.map(({ dx, dy }) => {
      const cx = Math.round(rect.width / 2 + dx);
      const cy = Math.round(rect.height / 2 + dy);
      const { lng, lat } = map.unproject([cx, cy]);
      return { x: rect.left + cx, y: rect.top + cy, lngLat: { lng, lat } };
    });
  }, CLICKS);
}

type MapLabel = { kind: string; label: string };

/** Length and title labels the map draws for measurements. */
async function mapLabels(page: Page): Promise<MapLabel[]> {
  return page.evaluate((layerIds) => {
    const map = (window as unknown as WindowWithMap).__carmaMap;
    if (!map) throw new Error("window.__carmaMap is not set");
    const layers = layerIds.filter((id) => map.getLayer(id));
    if (layers.length === 0) return [];
    return map.queryRenderedFeatures({ layers }).map((feature) => ({
      kind: String(feature.properties?.["kind"]),
      label: String(feature.properties?.["label"]),
    }));
  }, LABEL_LAYERS);
}

/** Great-circle distance with the mean earth radius @turf/length uses. */
function haversineMeters(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
}

/** "45,3 m", "412 m" or "1,02 km" (de-DE, labels.ts formatMeters). */
function parseMeters(text: string): number {
  const match = /([\d.]+(?:,\d+)?)\s*(km|m)\b/.exec(text);
  if (!match) throw new Error(`no length in "${text}"`);
  const value = Number(match[1].replace(/\./g, "").replace(",", "."));
  return match[2] === "km" ? value * 1000 : value;
}

test.describe("geoportal replay: measurement", () => {
  test.describe.configure({ timeout: softwareTimeout(120_000) });

  test("a measured line shows its length; reload ends measuring", async ({
    context,
    page,
  }, testInfo) => {
    network = await useRecordedNetwork(context, {
      ...RECORDINGS,
      name: "measurement",
    });

    await page.goto(`/${VIEW_HASH}`);
    await waitForMapIdle(page);

    const lineTool = page.locator('[data-test-id="measurement-draw-line"]');
    await expect(lineTool).toHaveCount(0);
    await page.locator('[data-test-id="measurement-control"]').click();
    // Measuring starts in line mode.
    await expect(lineTool).toHaveAttribute("aria-pressed", "true");

    // Single clicks set vertices, a double click on the last one ends the line.
    const points = await clickPoints(page);
    const last = points[points.length - 1];
    for (const point of points.slice(0, -1)) {
      await page.mouse.click(point.x, point.y);
    }
    await page.mouse.dblclick(last.x, last.y);

    const strecke = page.getByText(/^Strecke: /);
    await expect(strecke).toBeVisible({ timeout: softwareTimeout(15_000) });
    const infoText = (await strecke.textContent()) ?? "";
    await waitForMapIdle(page);
    const labels = await mapLabels(page);
    const expectedMeters = points
      .slice(1)
      .reduce(
        (sum, point, i) =>
          sum + haversineMeters(points[i].lngLat, point.lngLat),
        0
      );
    const ofKind = (kind: string) =>
      labels.filter((l) => l.kind === kind).map((l) => l.label);

    writeFileSync(
      testInfo.outputPath("measurement-state.json"),
      JSON.stringify(
        { url: page.url(), points, expectedMeters, infoText, labels },
        null,
        2
      )
    );

    const infoMeters = parseMeters(infoText);
    expect(
      Math.abs(infoMeters - expectedMeters) / expectedMeters,
      `info box ${infoText}, clicked ${expectedMeters.toFixed(1)} m`
    ).toBeLessThan(LENGTH_TOLERANCE);
    // The map labels each segment and shows the same total as the info box.
    expect(ofKind("segment")).toHaveLength(points.length - 1);
    expect(ofKind("total")).toEqual([infoText.replace(/^Strecke: /, "")]);
    expect(ofKind("title")).toEqual(["L1"]);

    if (network.mode === "replay") {
      await expect(page).toHaveScreenshot("measurement.png", SCREENSHOT);
    }

    // The reload button starts the page fresh, measuring off.
    const reloaded = page.waitForEvent("load", {
      timeout: softwareTimeout(30_000),
    });
    await page.locator('[data-test-id="reload-btn"]').click();
    await reloaded;
    await waitForMapIdle(page);
    await expect(
      page.locator('[data-test-id="measurement-control"]')
    ).toBeVisible();
    await expect(lineTool).toHaveCount(0);
  });
});
