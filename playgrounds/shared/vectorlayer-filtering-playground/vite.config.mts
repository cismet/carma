/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

// Use an environment variable to set the base URL
const base = process.env.BASE_URL || "/";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/playgrounds/shared/vectorlayer-filtering-playground",

  server: {
    port: 4200,
    host: "localhost",
    fs: {
      allow: ["../../../"],
    },
  },

  preview: {
    port: 4300,
    host: "localhost",
  },

  plugins: [rootTsconfigPaths(), react(), nxReadySignal()],
  base: base,
  // Uncomment this if you are using workers.
  // worker: {
  //  plugins: [ nxViteTsPaths() ],
  // },

  build: {
    outDir: "../../../dist/playgrounds/shared/vectorlayer-filtering-playground",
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
      reportsDirectory:
        "../../../coverage/playgrounds/shared/vectorlayer-filtering-playground",
      provider: "v8",
    },
  },
});
