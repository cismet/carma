import {
  setupAllMocks,
  mockGeoportalServices,
  runModalMenuTest,
} from "@carma-commons/e2e";
import { test, expect } from "@playwright/test";

test.describe("geoportal smoke test", () => {
  test.beforeEach(async ({ context, page }) => {
    await setupAllMocks(context);
    await mockGeoportalServices(context);
    await page.goto("/");
  });

  test("Map loads with key controls and buttons", async ({ page }) => {
    // The entry shows the boot map first and imports the app only after it
    // (bb64ed2dd), so the load event fires before the app exists. On CI the
    // Vite dev server then still compiles the app for several seconds, so
    // the first control gets 30 s; all later checks keep the default.
    // slow() makes the test budget 90 s so that wait fits in it.
    test.slow();
    await expect(
      page.locator('[data-test-id="zoom-in-control"]')
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-test-id="home-control"]')).toBeVisible();
    await expect(
      page.locator('[data-test-id="measurement-control"]')
    ).toBeVisible();
    await expect(page.locator('[data-test-id="3d-control"]')).toBeVisible();

    await expect(page.locator('[data-test-id="2d-control"]')).toHaveCount(0);

    await expect(
      page.locator('[data-test-id="compass-control"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-test-id="feature-info-control"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-test-id="helper-overlay-btn"]')
    ).toBeVisible();
    await expect(page.locator('[data-test-id="reload-btn"]')).toBeVisible();
    await expect(
      page.locator('[data-test-id="kartenebenen-hinzufügen-btn"]')
    ).toBeVisible();
    await expect(
      page.locator('[data-test-id="hintergrundkarte-btn"]')
    ).toBeVisible();
    await expect(page.locator('[data-test-id="speichern-btn"]')).toBeVisible();
    await expect(page.locator('[data-test-id="teilen-btn"]')).toBeVisible();
    await expect(page.locator('[data-test-id="fuzzy-search"]')).toBeVisible();

    await expect(page.locator("#cmdCloseModalApplicationMenu")).toHaveCount(0);

    await runModalMenuTest(page, {
      openButtonSelector: '[data-test-id="modal-menu-btn"]',
    });
  });
});
