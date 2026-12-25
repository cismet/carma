/**
 * Writes the controls of a first visit (`src/twins/wuppertal/default-shell/`) from a
 * running geoportal. Run it again when the controls of the start page change:
 *
 *   npx nx run geoportal:serve
 *   node apps/geoportal/scripts/store-default-shell.mjs http://localhost:4200
 *
 * The app stores its controls itself (`useUiShell`); this only opens the plain
 * start page in an empty browser, takes what it stored and leaves out what a
 * greyed out copy does not need.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const SHELL_KEY = "geoportal.uiShell:/";
const url = process.argv[2] ?? "http://localhost:4200";
const target = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../src/twins/wuppertal/default-shell"
);

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(`${url}/#/?ff=-tracking`);
await page.waitForFunction((key) => localStorage.getItem(key), SHELL_KEY);
// the app stores again when more of it has arrived
await page.waitForTimeout(6000);

const shell = await page.evaluate((key) => {
  const stored = JSON.parse(localStorage.getItem(key));
  const { body } = new DOMParser().parseFromString(stored.html, "text/html");
  const drop = [
    // texts for screen readers and the attribution, which names the layers
    '[id^="Dnd"]',
    '[data-testid="attribution-control"]',
    "#mapContainer",
  ];
  for (const element of body.querySelectorAll(drop.join(","))) element.remove();
  for (const element of body.querySelectorAll("*"))
    for (const { name } of [...element.attributes])
      if (/^(aria-|role$|tabindex$|title$|alt$|autocomplete$)/.test(name))
        element.removeAttribute(name);
  return { ...stored, html: body.innerHTML };
}, SHELL_KEY);
await browser.close();

fs.mkdirSync(target, { recursive: true });
fs.writeFileSync(path.join(target, "controls.html"), `${shell.html}\n`);
fs.writeFileSync(
  path.join(target, "controls.css"),
  `:host { ${shell.hostStyle}; }\n${shell.css}\n`
);
console.log(`stored in ${target}, root font size ${shell.rootFontSize}`);
