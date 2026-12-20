/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { rootTsconfigPaths } from "../../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir:
    "../../../../node_modules/.vite/libraries/mapping/annotations/builtin-tools",
  plugins: [rootTsconfigPaths()],
  build: {
    lib: {
      entry: "src/index.ts",
      name: "annotations-builtin-tools",
      formats: ["es"],
      fileName: () => "index.js",
    },
    outDir: "../../../../dist/libraries/mapping/annotations/builtin-tools",
    emptyOutDir: true,
    rolldownOptions: {
      external: [/^react(\/.*)?$/, /^three(\/.*)?$/, /^@carma.*/],
    },
  },
  test: {
    watch: false,
    globals: true,
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.spec.{ts,tsx}"],
    reporters: ["default"],
    coverage: {
      reportsDirectory:
        "../../../../coverage/libraries/mapping/annotations/builtin-tools",
      provider: "v8",
    },
  },
});
