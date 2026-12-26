import { defineConfig } from "vite";
import { rootTsconfigPaths } from "../../../../scripts/vite/root-tsconfig-paths";
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../../node_modules/.vite/libraries/mapping/gizmo/core",
  plugins: [rootTsconfigPaths()],
  build: {
    lib: {
      entry: "src/index.ts",
      name: "gizmo-core",
      formats: ["es"],
      fileName: () => "index.js",
    },
    outDir: "../../../../dist/libraries/mapping/gizmo/core",
    emptyOutDir: true,
  },
});
