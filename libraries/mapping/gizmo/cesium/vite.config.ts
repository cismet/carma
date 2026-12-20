import { defineConfig } from "vite";
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../../node_modules/.vite/libraries/mapping/gizmo/cesium",
  plugins: [],
  build: {
    lib: {
      entry: "src/index.ts",
      name: "gizmo-cesium",
      formats: ["es"],
      fileName: () => "index.js",
    },
    outDir: "../../../../dist/libraries/mapping/gizmo/cesium",
    emptyOutDir: true,
    rolldownOptions: {
      external: [/^react(\/.*)?$/, /^cesium(\/.*)?$/, /^@carma.*/],
    },
  },
});
