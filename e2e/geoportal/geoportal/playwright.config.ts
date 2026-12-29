import { defineConfig } from "@playwright/test";
import {
  appWebServer,
  chromeProject,
  softwareChromeProject,
  softwareTimeout,
} from "@carma-commons/e2e";

const REPLAY_SPECS = "**/replay/**/*.spec.ts";

/**
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: "./src/e2e",
  outputDir: "./test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "html",
  use: {
    baseURL: "http://localhost:4222",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // navigationTimeout: 15_000, // Reduce navigation timeout
    // actionTimeout: 10_000, // Add action timeout
    testIdAttribute: "data-test-id",
  },
  projects: [
    { ...chromeProject, testIgnore: REPLAY_SPECS },
    // The replay specs compare screenshots of the map, so they always draw in
    // software (see softwareChromeProject).
    {
      ...softwareChromeProject,
      testMatch: REPLAY_SPECS,
      dependencies: ["recordings"],
      expect: {
        timeout: softwareTimeout(5_000),
        // threshold is the per-pixel colour distance. At the default 0.2 a
        // fully blank base map differed in only 3.4 % of the pixels (pale map
        // colours count as equal to the grey page); at 0.05 it differs in 52 %.
        toHaveScreenshot: { maxDiffPixelRatio: 0.01, threshold: 0.05 },
      },
      retries: process.env.CI ? 1 : 0,
      use: {
        ...softwareChromeProject.use,
        // Without the film strip: taking it makes software drawing so slow
        // that the retry ran out of time where the first run did not.
        trace: { mode: "on-first-retry", screenshots: false },
      },
    },
    // Runs only when replay specs run (see README.md).
    { name: "recordings", testDir: "./src", testMatch: "recordings.setup.ts" },
  ],
  webServer: appWebServer({
    command: "npx nx dev geoportal --port=4222",
    url: "http://localhost:4222",
    reuseExistingServer: false,
    timeout: 60_000,
  }),
});
