/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { inlineHtmlScripts } from "../../../scripts/vite/inline-html-scripts";
import { geoportalRolldownOutput } from "../../../scripts/vite/geoportal-build";
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";
import { carmaApiJson } from "../../../libraries/carma-api/vite-plugin-api-json";
import { addonApiFunctions } from "../../../libraries/mapping/addons/src/lib/addon-api";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/apps/wuppertal/geoportal",

  // @excalidraw/excalidraw's entry reads process.env, which the browser has not
  define: {
    "process.env.IS_PREACT": JSON.stringify("true"),
  },

  server: {
    port: 4200,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    allowedHosts: ["localhost", "flexo.kg6.cismet.de"],
    fs: {
      allow: ["../../.."],
    },
  },

  preview: {
    port: 4300,
    host: "localhost",
    cors: true,
  },

  plugins: [
    rootTsconfigPaths(),
    inlineHtmlScripts(),
    react(),
    nxReadySignal(),
    // the app's API description, read by the MCP server that makes the AI's tools
    carmaApiJson(addonApiFunctions),
  ],

  worker: {
    // Module workers need ES output for their dynamically imported chunks.
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  build: {
    outDir: "../../../dist/apps/wuppertal/geoportal",
    reportCompressedSize: true,
    // 'hidden' generates sourcemaps but doesn't reference them in bundle
    sourcemap: process.env.NODE_ENV === 'production' ? 'hidden' : true,
    // Disable minification in development for readable stack traces
    minify: process.env.NODE_ENV === 'production' ? 'esbuild' : false,
    // Reduce memory pressure during build
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      output: geoportalRolldownOutput,
    },
  },

  test: {
    globals: true,
    cache: {
      dir: "../../../node_modules/.vitest",
    },
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // the app's own specs run here: they need an instance, see vitest.setup.ts
    include: [
      "src/**/*.spec.{ts,tsx}",
      "../../shared/carma-twin/src/**/*.spec.{ts,tsx}",
    ],

    reporters: ["default"],
    coverage: {
      reportsDirectory: "../../../coverage/apps/wuppertal/geoportal",
      provider: "v8",
    },
  },
});
