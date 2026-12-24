import type { CoreApiCalls } from "@carma-api";
import {
  carmaPage,
  mockGeoportalServices,
  setupAllMocks,
} from "@carma-commons/e2e";
import { test } from "@playwright/test";

import { expectMapAt } from "../utils/map-position";

const ELSEWHERE = { lat: 51.2565, lng: 7.1495, zoom: 16 };
/** `DEFAULT_HOME_VIEW_REF` of the geoportal */
const HOME = { lat: 51.2725716, lng: 7.1999207, zoom: 18 };

test.describe("geoportal home", () => {
  test.beforeEach(async ({ context, page }) => {
    await setupAllMocks(context);
    await mockGeoportalServices(context);
    await page.goto("/");
  });

  test("Clicking home takes the map to the home view", async ({ page }) => {
    const twin = await carmaPage<CoreApiCalls>(page);
    await twin.call("mapping2D.flyTo", ELSEWHERE);
    await expectMapAt(twin, ELSEWHERE);

    await page.getByTestId("home-control").click();
    await expectMapAt(twin, HOME);
  });
});
