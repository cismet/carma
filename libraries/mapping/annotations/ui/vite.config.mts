/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { rootTsconfigPaths } from "../../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../../node_modules/.vite/libraries/mapping/annotations/ui",
  plugins: [rootTsconfigPaths()],
  build: {
    lib: {
      entry: "src/index.ts",
      name: "annotations-ui",
      formats: ["es"],
      fileName: () => "index.js",
    },
    outDir: "../../../../dist/libraries/mapping/annotations/ui",
    emptyOutDir: true,
    rolldownOptions: {
      external: [/^react(\/.*)?$/, /^react-dom(\/.*)?$/, /^@carma.*/],
    },
  },
  test: {
    watch: false,
    globals: true,
    environment: "jsdom",
    include: ["src/**/*.spec.{ts,tsx}"],
    reporters: ["default"],
    coverage: {
      reportsDirectory: "../../../../coverage/libraries/mapping/annotations/ui",
      provider: "v8",
    },
  },
});
