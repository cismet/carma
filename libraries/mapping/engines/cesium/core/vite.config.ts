/// <reference types='vitest/config' />
import * as path from "path";

import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import { rootTsconfigPaths } from "../../../../../scripts/vite/root-tsconfig-paths";
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir:
    "../../../../../node_modules/.vite/libraries/mapping/engines/cesium/core",
  plugins: [rootTsconfigPaths(), dts({
      entryRoot: "src",
      tsconfigPath: path.join(__dirname, "tsconfig.lib.json"),
    })],
  build: {
    outDir: "../../../../../dist/libraries/mapping/engines/cesium/core",
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: "src/index.ts",
      name: "core",
      fileName: "index",
      formats: ["es"],
    },
    rolldownOptions: {
      external: [],
    },
  },
  test: {
    watch: false,
    globals: true,
    environment: "node",
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    reporters: ["default"],
    coverage: {
      reportsDirectory:
        "../../../../../coverage/libraries/mapping/engines/cesium/core",
      provider: "v8",
    },
  },
});
