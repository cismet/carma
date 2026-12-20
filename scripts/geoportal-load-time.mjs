#!/usr/bin/env node
// Geoportal load time on this machine, one or more feature flag variants side
// by side. Reads the User Timing marks the boot map and the app map set
// (`carma:boot-map:*`, `carma:map:*`, see maplibre `startupTimings.ts` and
// `boot/index.ts`) and the bytes loaded until the map's first idle.
//
//   node scripts/geoportal-load-time.mjs [url] [options]
//
//   url            default http://localhost:4216/ (any geoportal build works,
//                  e.g. a PR preview)
//   --runs <n>     loads per variant, default 5
//   --ff <flags>   one variant per --ff, flags as in the url (`a.b`); `none`
//                  is the plain url. Default: --ff none --ff noStyleOptimization.
//                  `-tracking` is always added, so no variant sends page views
//   --net <p>      none | cable (50/10 Mbit/s, 20 ms) | 4g (10/3 Mbit/s, 60 ms);
//                  throttles the page only, not the tile requests of
//                  MapLibre's web workers
//   --headed       show the browser windows (default headless)
//   --json         print all single results as JSON as well
//
// Each run is a cold load in a fresh browser context (empty http cache, first
// visit boot map) followed by a warm load in the same context. Variants take
// turns run by run, so drift of the network or the tile server spreads over
// all of them. Byte counts are what the page asked for until the first idle;
// for warm loads they include responses from the http cache. Needs WebGL on a real GPU: the renderer is printed first, and
// software rendering (SwiftShader, llvmpipe) gives timings of no use. Too many
// Chromium browsers at once (Specula, other test runs) can cost the GPU
// process, then the map never reaches its first idle.
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const flagValues = args.flatMap((arg, i) =>
  args[i - 1] === "--ff" ? [arg] : []
);
const VALUED = new Set(["--runs", "--ff", "--net"]);
const url =
  args.find((arg, i) => !arg.startsWith("--") && !VALUED.has(args[i - 1])) ??
  "http://localhost:4216/";
const runs = Number(option("--runs") ?? 5);
const net = option("--net") ?? "none";
const headed = args.includes("--headed");
const printJson = args.includes("--json");
const variants = flagValues.length
  ? flagValues
  : ["none", "noStyleOptimization"];

const NETWORKS = {
  none: null,
  cable: {
    latency: 20,
    downloadThroughput: 50e6 / 8,
    uploadThroughput: 10e6 / 8,
  },
  "4g": {
    latency: 60,
    downloadThroughput: 10e6 / 8,
    uploadThroughput: 3e6 / 8,
  },
};
if (!(net in NETWORKS)) throw new Error(`unknown --net ${net}`);

const MARKS = [
  "carma:boot-map:constructed",
  "carma:boot-map:first-tile",
  "carma:boot-map:released",
  "carma:map:constructed",
  "carma:map:style-load",
  "carma:map:first-tile",
  "carma:map:first-idle",
];
const LOAD_TIMEOUT = 90_000;

/**
 * the url with `ff=<flags>` in its hash (`#/?ff=...`), as the app reads it.
 * Every variant gets `-tracking` too, so test loads send no page views to
 * the Matomo instance.
 */
const withFlags = (base, flags) => {
  const ff = flags === "none" ? "-tracking" : `${flags}.-tracking`;
  const [path, hash = "/"] = base.split("#");
  const joiner = hash.includes("?") ? "&" : "?";
  return `${path}#${hash}${joiner}ff=${ff}`;
};

/**
 * Bytes over the wire (body as transferred plus headers) per request. Taken
 * from the browser context, not the page's DevTools session: MapLibre fetches
 * its tiles in web workers, which only the context sees.
 */
const trackBytes = (context) => {
  let pending = [];
  let counting = true;
  context.on("requestfinished", (request) => {
    if (!counting) return;
    pending.push(
      request
        .sizes()
        .then((s) => ({
          url: request.url(),
          size: s.responseBodySize + s.responseHeadersSize,
        }))
        .catch(() => ({ url: request.url(), size: 0 }))
    );
  });
  return {
    stop: async () => {
      counting = false;
      const done = await Promise.all(pending);
      const sum = (test) =>
        Math.round(
          done.filter((r) => test(r.url)).reduce((a, r) => a + r.size, 0) / 1024
        );
      return {
        alkisKB: sum((u) => /tiles\.cismet\.de\/alkis/.test(u)),
        tilesKB: sum((u) => u.includes("tiles.cismet.de")),
        totalKB: sum(() => true),
      };
    },
    reset: () => {
      pending = [];
      counting = true;
    },
  };
};

const load = async (page, target, bytes) => {
  bytes.reset();
  await page.goto(target, { waitUntil: "commit" });
  try {
    await page.waitForFunction(
      () => performance.getEntriesByName("carma:map:first-idle").length > 0,
      null,
      { timeout: LOAD_TIMEOUT, polling: 50 }
    );
  } catch {
    await bytes.stop();
    return { failed: true };
  }
  const sizes = await bytes.stop();
  const marks = await page.evaluate((names) => {
    const out = {};
    for (const name of names) {
      out[name.replace("carma:map:", "").replace("carma:boot-map:", "boot-")] =
        performance.getEntriesByName(name)[0]?.startTime;
    }
    return out;
  }, MARKS);
  // first map content on screen, from whichever map drew first
  const firstMap = Math.min(
    marks["boot-first-tile"] ?? Infinity,
    marks["first-tile"] ?? Infinity
  );
  return { "FIRST-MAP": firstMap, ...marks, ...sizes };
};

const browser = await chromium.launch({
  headless: !headed,
  channel: process.env.CHANNEL ?? "chromium",
  args: ["--window-size=1600,1000"],
});

const results = Object.fromEntries(
  variants.map((v) => [v, { cold: [], warm: [] }])
);
let rendererShown = false;
for (let run = 0; run < runs; run++) {
  for (const variant of variants) {
    const target = withFlags(url, variant);
    const context = await browser.newContext({
      viewport: { width: 1600, height: 1000 },
    });
    const page = await context.newPage();
    const bytes = trackBytes(context);
    if (NETWORKS[net]) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        ...NETWORKS[net],
      });
    }
    const cold = await load(page, target, bytes);
    await page.goto("about:blank");
    const warm = await load(page, target, bytes);
    if (!rendererShown) {
      const renderer = await page.evaluate(() => {
        const gl = document.createElement("canvas").getContext("webgl2");
        const info = gl?.getExtension("WEBGL_debug_renderer_info");
        return info
          ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
          : "no WebGL";
      });
      console.error(`renderer: ${renderer}`);
      if (/swiftshader|llvmpipe|no webgl/i.test(renderer)) {
        console.error("warning: no GPU rendering, timings are of no use");
      }
      rendererShown = true;
    }
    results[variant].cold.push(cold);
    results[variant].warm.push(warm);
    const show = (r) =>
      r.failed ? "failed" : `${Math.round(r["first-idle"])} ms`;
    console.error(
      `run ${run + 1}/${runs} ${variant}: first idle cold ${show(
        cold
      )}, warm ${show(warm)}`
    );
    await context.close();
  }
}
await browser.close();

const median = (values) => {
  const sorted = values
    .filter((v) => typeof v === "number" && Number.isFinite(v))
    .sort((a, b) => a - b);
  return sorted.length
    ? Math.round(sorted[Math.floor(sorted.length / 2)])
    : undefined;
};
const keys = [
  "FIRST-MAP",
  ...MARKS.map((m) =>
    m.replace("carma:map:", "").replace("carma:boot-map:", "boot-")
  ),
  "alkisKB",
  "tilesKB",
  "totalKB",
];

console.log(
  `\n${url}  net=${net}  runs=${runs}  medians (ms, KB until first idle)`
);
for (const kind of ["cold", "warm"]) {
  const header = ["", ...variants.map((v) => `${kind} ${v}`)];
  const rows = keys.map((key) => [
    key,
    ...variants.map((v) =>
      String(median(results[v][kind].map((r) => r[key])) ?? "-")
    ),
  ]);
  const failed = [
    "failed",
    ...variants.map((v) =>
      String(results[v][kind].filter((r) => r.failed).length)
    ),
  ];
  const table = [header, ...rows, failed];
  const widths = header.map((_, col) =>
    Math.max(...table.map((row) => row[col].length))
  );
  console.log("");
  for (const row of table) {
    console.log(
      row
        .map((cell, col) =>
          col === 0 ? cell.padEnd(widths[col]) : cell.padStart(widths[col])
        )
        .join("  ")
    );
  }
}
if (printJson)
  console.log(JSON.stringify({ url, net, runs, results }, null, 1));
