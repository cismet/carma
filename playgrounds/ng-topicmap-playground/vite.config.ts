/// <reference types='vitest' />

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../scripts/vite/root-tsconfig-paths";

export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
  },
    root: __dirname,
    cacheDir: "../../node_modules/.vite/playgrounds/ng-topicmap-playground",

    server: {
      port: 4200,
      // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
      host: process.env.CARMA_DEV_HOST || "localhost",
      fs: {
        allow: ["../../"],
      },
    },

    preview: {
      port: 4300,
      host: "localhost",
    },

    plugins: [rootTsconfigPaths(), react(), nxReadySignal()],
    base: process.env.BASE_URL || "/",
    worker: {
      // The terrain worker graph code-splits; iife workers cannot.
      format: "es" as const,
      plugins: () => [rootTsconfigPaths()],
    },
    optimizeDeps: {
      include: ["maplibre-gl"],
      esbuildOptions: {
        target: "es2022",
      },
    },

    esbuild: {
      supported: {
        "class-field": true,
        "class-static-field": true,
      },
    },

    build: {
      target: "es2022",
      outDir: "../../dist/playgrounds/ng-topicmap-playground",
      // Vite does not empty output directories outside the project root unless
      // explicitly told to. This also removes obsolete data copied by older
      // builds before Nx snapshots the new application output.
      emptyOutDir: true,
      reportCompressedSize: true,
      commonjsOptions: {
        transformMixedEsModules: true,
      },
    },

    test: {
      globals: true,
      cache: {
        dir: "../../node_modules/.vitest",
      },
      environment: "jsdom",
      include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],

      reporters: ["default"],
      coverage: {
        reportsDirectory: "../../coverage/playgrounds/ng-topicmap-playground",
        provider: "v8" as const,
      },
    },
}));
