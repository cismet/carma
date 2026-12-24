import type { CoreApiCalls } from "@carma-api";
import {
  carmaPage,
  mockGeoportalServices,
  setupAllMocks,
} from "@carma-commons/e2e";
import { test } from "@playwright/test";

import { expectMapAt } from "../utils/map-position";

const START = { lat: 51.2565, lng: 7.1495, zoom: 16 };

test.describe("Geoportal zoom", () => {
  test.beforeEach(async ({ context, page }) => {
    await setupAllMocks(context);
    await mockGeoportalServices(context);
    await page.goto("/");
  });

  test("The zoom buttons go one step in and back out", async ({ page }) => {
    const twin = await carmaPage<CoreApiCalls>(page);
    await twin.call("mapping2D.flyTo", START);
    await expectMapAt(twin, START);

    await page.getByTestId("zoom-in-control").click();
    await expectMapAt(twin, { ...START, zoom: START.zoom + 1 });

    await page.getByTestId("zoom-out-control").click();
    await expectMapAt(twin, START);
  });
});
