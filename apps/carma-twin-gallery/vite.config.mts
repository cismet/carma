import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from "@nx/vite/plugins/nx-ready-signal.plugin";
import { geoportalRolldownOutput } from "../../scripts/vite/geoportal-build";
import { rootTsconfigPaths } from "../../scripts/vite/root-tsconfig-paths";

const CITIES = ["hamburg", "bremen", "freiburg", "solingen", "remscheid"];
const outDir = resolve(__dirname, "../../dist/apps/carma-twin-gallery");

/** files the geoportal reads at runtime from its own public folder */
const APP_FILES = [
  "icons/add-layers.png",
  "icons/focus-on.png",
  "icons/focus-off.png",
  "images/error.jpg",
  "assets/draco",
];
const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".wasm": "application/wasm",
};

const geoportalPublicFiles = (): Plugin => {
  const publicDir = resolve(__dirname, "../geoportal/public");
  return {
    name: "geoportal-public-files",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = decodeURIComponent((request.url ?? "").split("?")[0]);
        const wanted = APP_FILES.some(
          (file) => path === `/${file}` || path.startsWith(`/${file}/`)
        );
        const file = join(publicDir, path);
        if (
          !wanted ||
          !file.startsWith(publicDir) ||
          !existsSync(file) ||
          !statSync(file).isFile()
        ) {
          next();
          return;
        }
        const type = CONTENT_TYPES[extname(file)];
        if (type) response.setHeader("Content-Type", type);
        createReadStream(file).pipe(response);
      });
    },
    closeBundle() {
      if (this.environment.mode !== "build" || !existsSync(outDir)) return;
      for (const file of APP_FILES) {
        cpSync(join(publicDir, file), join(outDir, file), { recursive: true });
      }
    },
  };
};

export default defineConfig({
  root: __dirname,
  cacheDir: "../../node_modules/.vite/apps/carma-twin-gallery",
  resolve: { tsconfigPaths: true },
  // one page per city, so an unknown address is an error and not the start page
  appType: "mpa",

  // @excalidraw/excalidraw's entry reads process.env, which the browser has not
  define: { "process.env.IS_PREACT": JSON.stringify("true") },

  server: {
    port: 4216,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    allowedHosts: ["localhost", "flexo.kg6.cismet.de"],
    fs: { allow: ["../.."] },
  },
  preview: { port: 4316, host: "localhost", cors: true },

  plugins: [
    rootTsconfigPaths(),
    react(),
    geoportalPublicFiles(),
    nxReadySignal(),
  ],

  worker: {
    // Module workers need ES output for their dynamically imported chunks.
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  build: {
    outDir,
    emptyOutDir: true,
    reportCompressedSize: false,
    sourcemap: false,
    minify: process.env.NODE_ENV === "production" ? "esbuild" : false,
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      input: Object.fromEntries(
        ["", ...CITIES].map((city) => [
          city || "index",
          join(__dirname, city, "index.html"),
        ])
      ),
      output: geoportalRolldownOutput,
    },
  },
});
