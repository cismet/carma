import { softwareTimeout } from "@carma-commons/e2e";
import { expect, type Page } from "@playwright/test";

/**
 * The Kindertagesstätten entry: found by searching "Kita" (its card does not
 * contain that word), and its layers, which the app names after the entry's
 * config key.
 */
export const KITA = {
  search: "Kita",
  cardTitle: /Kindertages\s*stätten/,
  layerPrefix: "wuppPOI:poi_kita-",
  iconLayer: "wuppPOI:poi_kita-icon",
};

/**
 * Opens the layer catalogue, searches, adds the first card that matches and
 * closes the catalogue again. Returns the texts of the matching cards.
 */
export async function addLayerFromCatalogue(
  page: Page,
  entry: { search: string; cardTitle: RegExp }
): Promise<string[]> {
  await page.getByTestId("kartenebenen-hinzufügen-btn").click();
  const catalogue = page.locator(".ant-modal-content");
  await expect(catalogue).toBeVisible();
  await page.getByPlaceholder("Suchbegriff eingeben").fill(entry.search);
  const cards = page
    .getByTestId("card-layer-prev")
    .filter({ hasText: entry.cardTitle });
  await expect(cards.first()).toBeVisible({ timeout: softwareTimeout(30_000) });
  const titles = await cards.allInnerTexts();
  await cards.first().getByTestId("apply-layer-to-map").click();
  // The catalogue's close button: a FontAwesome X, one per screen size. The
  // first visible button in its header is the search button.
  await catalogue
    .locator('button:has(svg[data-icon="x"]):visible')
    .first()
    .click();
  await expect(catalogue).toBeHidden();
  return titles;
}
