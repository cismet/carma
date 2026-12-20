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
  cacheDir: "../../../node_modules/.vite/libraries/mapping/lightbox",

  plugins: [rootTsconfigPaths(), dts({
      entryRoot: "src",
      tsconfigPath: path.join(__dirname, "tsconfig.lib.json"),
    })],

  build: {
    outDir: "../../../dist/libraries/mapping/lightbox",
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: "src/index.ts",
      name: "carma-mapping-lightbox",
      fileName: "index",
      formats: ["es", "cjs"],
    },
    rolldownOptions: {
      external: [],
    },
  },
});
