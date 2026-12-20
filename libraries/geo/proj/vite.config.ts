/// <reference types='vitest/config' />
import * as path from "path";

import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libraries/geo/proj',
  plugins: [rootTsconfigPaths(), dts({
      entryRoot: "src",
      tsconfigPath: path.join(__dirname, "tsconfig.lib.json"),
    })],
  build: {
    outDir: '../../../dist/libraries/geo/proj',
    reportCompressedSize: true,
    sourcemap: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: "src/index.ts",
      name: "proj",
      fileName: "index",
      formats: ["es"],
    },
    rolldownOptions: {
      external: ["@carma-geo/data-structures"],
    },
  },
  test: {
    watch: false,
    globals: true,
    environment: "node",
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    reporters: ["default"],
    coverage: {
      reportsDirectory: "../../../coverage/libraries/geo/proj",
      provider: "v8",
    },
  },
});
