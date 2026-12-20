/// <reference types='vitest' />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

const base = process.env.BASE_URL || "/";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/apps/topicmaps/ng-stadtplan",

  server: {
    port: 4200,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    fs: {
      allow: ["../../.."],
    },
  },

  preview: {
    port: 4300,
    host: "localhost",
  },

  plugins: [rootTsconfigPaths(), react(), nxReadySignal()],
  base: base,
  worker: {
    // Module workers need ES output for their dynamically imported chunks.
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  optimizeDeps: {
    include: ["maplibre-gl", "leaflet-snap"],
    esbuildOptions: {
      target: "es2022",
      supported: {
        "class-field": true,
        "class-static-field": true,
      },
    },
  },

  esbuild: {
    supported: {
      "class-field": true,
      "class-static-field": true,
    },
  },

  build: {
    outDir: "../../../dist/apps/topicmaps/ng-stadtplan",
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  test: {
    globals: true,
    cache: {
      dir: "../../../node_modules/.vitest",
    },
    environment: "jsdom",
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],

    reporters: ["default"],
    coverage: {
      reportsDirectory: "../../../coverage/apps/topicmaps/ng-stadtplan",
      provider: "v8",
    },
  },
});
