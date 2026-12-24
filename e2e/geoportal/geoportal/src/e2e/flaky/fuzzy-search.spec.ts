import type { CoreApiCalls } from "@carma-api";
import { carmaPage, setupAllMocks } from "@carma-commons/e2e";
import { expect, test } from "@playwright/test";

import { expectMapAt } from "../utils/map-position";

/** where the mocked address list of `setupAllMocks` has "Achenbachstr. 1" */
const ACHENBACHSTR_1 = { lat: 51.266114, lng: 7.123711, zoom: 18 };

/**
 * Not `mockGeoportalServices`: it answers every request to
 * wupp-digitaltwin-assets with an empty list, and the search then finds
 * nothing at all.
 */
const EMPTY_LISTS = [
  "**/data/additionalLayerConfig.json*",
  "https://wupp-3d-data.cismet.de/**",
  "https://wupptomo.cismet.de/**",
];

test.describe("geoportal fuzzy search test", () => {
  test.beforeEach(async ({ context, page }) => {
    await setupAllMocks(context);
    for (const url of EMPTY_LISTS) {
      await context.route(url, (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "[]",
        })
      );
    }
    await page.goto("/");
  });

  test("Picking an address takes the map there", async ({ page }) => {
    const twin = await carmaPage<CoreApiCalls>(page);
    const input = page.locator(".ant-select-selection-search-input");
    const dropdown = page.locator(".fuzzy-dropdownwrapper");
    const address = (name: string) => dropdown.getByText(name, { exact: true });

    // The address list arrives after the map. A term typed before that is not
    // searched until the next key, so type until the list answers.
    await expect(async () => {
      await input.fill("");
      await input.pressSequentially("Achenbachstr");
      await expect(address("Achenbachstr. 9")).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });

    await address("Achenbachstr. 1").click();
    await expect(dropdown).toBeHidden();
    await expectMapAt(twin, ACHENBACHSTR_1);
  });
});
