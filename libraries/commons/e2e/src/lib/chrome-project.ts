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

/**
 * `chromeProject` with WebGL always drawn in software (SwiftShader), also on a
 * machine that has a GPU. For specs that compare screenshots of a map: the
 * picture then comes from the same renderer on every machine and in CI.
 *
 * It also takes the GPU out of local runs. On a loaded machine with many
 * Chromium GPU processes the headless browser left the geoportal page white on
 * the GPU paths (17.12.2026: 0 of 6 runs), while software rendering drew it in
 * 6 of 6.
 *
 * Give it the screenshot specs with `testMatch` and keep them away from
 * `chromeProject` with `testIgnore`.
 */
export const softwareChromeProject: PlaywrightTestProject = {
  ...chromeProject,
  name: "chrome-software",
  use: {
    ...chromeProject.use,
    launchOptions: {
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    },
  },
};

/**
 * A time limit for steps that wait for a map drawn in software, given as the
 * limit on a developer machine. The GitHub runners have four cores and no GPU:
 * one frame of the vector Stadtplan at city zoom took 4 to 10 s there
 * (29.12.2026), about four times as long as locally.
 */
export const softwareTimeout = (ms: number) =>
  process.env["CI"] ? ms * 4 : ms;
