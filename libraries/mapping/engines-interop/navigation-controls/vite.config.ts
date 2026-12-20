/// <reference types='vitest/config' />
import * as path from "path";

import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import { rootTsconfigPaths } from "../../../../scripts/vite/root-tsconfig-paths";
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir:
    "../../../../node_modules/.vite/libraries/mapping/engines-interop/navigation-controls",

  plugins: [rootTsconfigPaths(), dts({
      entryRoot: "src",
      tsconfigPath: path.join(__dirname, "tsconfig.lib.json"),
    })],

  build: {
    outDir:
      "../../../../dist/libraries/mapping/engines-interop/navigation-controls",
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: "src/index.ts",
      name: "engines-interop-navigation-controls",
      fileName: "index",
      formats: ["es", "cjs"],
    },
    rolldownOptions: {
      external: [],
    },
  },

  test: {
    globals: true,
    cache: {
      dir: "../../../../node_modules/.vitest",
    },
    environment: "node",
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    reporters: ["default"],
    coverage: {
      reportsDirectory:
        "../../../../coverage/libraries/mapping/engines-interop/navigation-controls",
      provider: "v8",
    },
  },
});
