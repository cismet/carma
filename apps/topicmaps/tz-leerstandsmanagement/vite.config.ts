/// <reference types='vitest' />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/apps/topicmaps/tz-leerstandsmanagement",

  server: {
    port: 4213,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    fs: {
      allow: ["../../.."],
    },
  },

  preview: {
    port: 4313,
    host: "localhost",
  },

  plugins: [rootTsconfigPaths(), react(), nxReadySignal()],

  // The maplibre engine spawns module workers (tileset hierarchy); their
  // bundles need the tsconfig path aliases and ES output too.
  worker: {
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  // maplibre-gl stringifies functions to build its workers; esbuild's
  // __publicField helper for downlevelled class fields is missing in that
  // worker scope and the GeoJSON source dies with "__publicField is not
  // defined". Keep class fields native in dev pre-bundling and in the build.
  optimizeDeps: {
    include: ["maplibre-gl"],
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
    outDir: "../../../dist/apps/topicmaps/tz-leerstandsmanagement",
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  define: {
    "import.meta.vitest": undefined,
  },
});
