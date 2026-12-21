import { defineConfig } from "@playwright/test";
import { appWebServer, chromeProject } from "@carma-commons/e2e";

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
  projects: [chromeProject],
  webServer: appWebServer({
    command: "npx nx serve luftmessstationen --port=4222",
    url: "http://localhost:4222",
    reuseExistingServer: false,
    timeout: 60_000,
  }),
});
