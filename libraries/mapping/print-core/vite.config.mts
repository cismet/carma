/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import * as path from "path";
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/libraries/mapping/print-core",

  plugins: [rootTsconfigPaths(), dts({
      entryRoot: "src",
      tsconfigPath: path.join(__dirname, "tsconfig.lib.json"),
    })],

  build: {
    outDir: "../../../dist/libraries/mapping/print-core",
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      // The core barrel is the package's main entry. The engine-coupled code
      // (./ui, ./leaflet, ./maplibre) is consumed via tsconfig source aliases,
      // so it does not need its own build outputs here.
      entry: "src/index.ts",
      name: "carma-mapping-print-core",
      fileName: "index",
      formats: ["es", "cjs"],
    },
    rolldownOptions: {
      external: [],
    },
  },
});
