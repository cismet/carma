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
    "../../../../../node_modules/.vite/libraries/mapping/engines/three/primitives",

  plugins: [rootTsconfigPaths(), dts({
      entryRoot: "src",
      tsconfigPath: path.join(__dirname, "tsconfig.lib.json"),
    })],

  build: {
    outDir: "../../../../../dist/libraries/mapping/engines/three/primitives",
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: "src/index.ts",
      name: "carma-map-engines-three-primitives",
      fileName: "index",
      formats: ["es", "cjs"],
    },
    rolldownOptions: {
      external: ["three"],
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    reporters: ["default"],
  },
});
