import { setupAllMocks, mockGeoportalServices } from "@carma-commons/e2e";
import { test, expect } from "@playwright/test";

test.describe("geoportal layer group icon", () => {
  test.beforeEach(async ({ context, page }) => {
    await setupAllMocks(context);
    await mockGeoportalServices(context);
    await page.goto("/");
  });

  test("Toggle visibility of layer group button", async ({ page }) => {
    const btn = page.locator("#layer-karte").getByRole("button");
    // The panel renders a desktop and a mobile copy of the label
    // (SecondaryView.tsx); only one is visible per viewport.
    const slider = page.locator('label[for="opacity-slider"]:visible', {
      hasText: "Transparenz:",
    });
    await expect(slider).toHaveCount(0);

    await expect(btn).toBeVisible();

    await btn.click();
    await expect(slider).toBeVisible();

    await btn.click();
    await expect(slider).toHaveCount(0);
  });
});
