import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/apps/shared/cage-showcase",
  server: {
    port: 4790,
    host: "localhost",
    fs: {
      allow: ["../../.."],
    },
  },
  preview: {
    port: 4791,
    host: "localhost",
  },
  plugins: [rootTsconfigPaths(), react(), nxReadySignal()],
  build: {
    outDir: "../../../dist/apps/shared/cage-showcase",
    emptyOutDir: true,
    reportCompressedSize: true,
    // the live demos bundle cage code; no source maps, so none of it ships
    // in readable form
    sourcemap: false,
    rollupOptions: {
      // German at the root, English under /en/, as on www.cismet.de
      input: {
        main: resolve(__dirname, "index.html"),
        en: resolve(__dirname, "en/index.html"),
      },
    },
  },
});
