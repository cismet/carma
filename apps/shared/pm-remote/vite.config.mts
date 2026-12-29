/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/apps/shared/pm-remote",

  // A phone on the same network reaches the dev server only when started with
  // CARMA_DEV_HOST=0.0.0.0 (see GHSA-p4f5-76q4-ffq7: never expose a Vite 5 dev server by default)
  server: {
    port: 4210,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    fs: {
      allow: ["../../.."],
    },
    // The deployed relay only answers the Pages origin. Relay base `/relay`
    // reaches it through this server, so a dev remote (desk or phone) can
    // drive the real display without a local relay.
    proxy: {
      "/relay": {
        target: "https://relay-wupp-digitaltwin.cismet.de",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/relay/, ""),
      },
      // The relay `npx nx run map-relay:serve` starts, for a phone that
      // reaches this server over the network (e.g. https via flexo) and
      // cannot see the desk's localhost.
      "/local-relay": {
        target: "http://localhost:8099",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/local-relay/, ""),
      },
    },
  },

  preview: {
    port: 4310,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
  },

  plugins: [rootTsconfigPaths(), react(), nxReadySignal()],

  build: {
    outDir: "../../../dist/apps/shared/pm-remote",
    emptyOutDir: true,
    reportCompressedSize: true,
  },

  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.spec.ts"],
  },
});
