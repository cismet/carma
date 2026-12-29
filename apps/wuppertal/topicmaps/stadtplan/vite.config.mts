/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../../scripts/vite/root-tsconfig-paths";
import { carmaApiJson } from "../../../../libraries/carma-api/vite-plugin-api-json";
import { addonApiFunctions } from "../../../../libraries/mapping/addons/src/lib/addon-api";

const base = process.env.BASE_URL || "/";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../../node_modules/.vite/apps/wuppertal/topicmaps/stadtplan",

  server: {
    port: 4200,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    fs: {
      allow: ["../../../.."],
    },
  },

  preview: {
    port: 4300,
    host: "localhost",
  },

  plugins: [
    rootTsconfigPaths(),
    react(),
    nxReadySignal(),
    // the description of the app's carma API, next to the app
    carmaApiJson(addonApiFunctions),
  ],
  base: base,
  worker: {
    // Module workers need ES output for their dynamically imported chunks.
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  optimizeDeps: {
    include: ["maplibre-gl", "leaflet-snap"],
  },

  build: {
    outDir: "../../../../dist/apps/wuppertal/topicmaps/stadtplan",
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  test: {
    globals: true,
    cache: {
      dir: "../../../../node_modules/.vitest",
    },
    environment: "jsdom",
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],

    reporters: ["default"],
    coverage: {
      reportsDirectory: "../../../../coverage/apps/wuppertal/topicmaps/stadtplan",
      provider: "v8",
    },
  },
});
