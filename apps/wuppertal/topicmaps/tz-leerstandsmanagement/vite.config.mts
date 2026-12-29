/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../../node_modules/.vite/apps/wuppertal/topicmaps/tz-leerstandsmanagement",

  server: {
    port: 4213,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    fs: {
      allow: ["../../../.."],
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

  optimizeDeps: {
    include: ["maplibre-gl"],
  },

  build: {
    outDir: "../../../../dist/apps/wuppertal/topicmaps/tz-leerstandsmanagement",
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  define: {
    "import.meta.vitest": undefined,
  },
});
