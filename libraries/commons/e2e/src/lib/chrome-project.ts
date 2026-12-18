import type { PlaywrightTestProject } from "@playwright/test";

/**
 * The browser project every carma E2E config runs.
 *
 * `PW_CHANNEL=chrome` (set in CI) selects the system Google Chrome; without it
 * Playwright uses its bundled Chromium.
 *
 * `--enable-unsafe-swiftshader`: the GitHub-hosted ubuntu runners have no GPU.
 * Up to Chrome 158 Chrome fell back to SwiftShader (software WebGL) on its own;
 * Chrome 159 (runner image ubuntu-26.04 20261214) no longer does, so MapLibre
 * gets no WebGL context and every control rendered inside the map (fuzzy
 * search, zoom buttons) never appears. The flag brings the fallback back.
 * Where a GPU exists (local machines) Chrome keeps using it. "Unsafe" refers to
 * WebGL from untrusted pages without a GPU sandbox; the tests only load the
 * local dev server.
 */
export const chromeProject: PlaywrightTestProject = {
  name: "chrome",
  use: {
    channel: process.env["PW_CHANNEL"] || undefined,
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
};
