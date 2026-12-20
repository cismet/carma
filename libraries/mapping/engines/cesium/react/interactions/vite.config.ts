import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { rootTsconfigPaths } from "../../../../../../scripts/vite/root-tsconfig-paths";
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir:
    "../../../../../../node_modules/.vite/libraries/mapping/engines/cesium/react/interactions",
  plugins: [rootTsconfigPaths(), react()],
  build: {
    lib: {
      entry: "src/index.ts",
      name: "cesium-react-interactions",
      formats: ["es"],
      fileName: () => "index.js",
    },
    outDir:
      "../../../../../../dist/libraries/mapping/engines/cesium/react/interactions",
    emptyOutDir: true,
    rolldownOptions: {
      external: [
        /^react(\/.*)?$/,
        /^react-dom(\/.*)?$/,
        /^cesium(\/.*)?$/,
        /^@carma.*/,
      ],
    },
  },
  test: {
    watch: false,
    globals: true,
    environment: "jsdom",
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    reporters: ["default"],
    coverage: {
      reportsDirectory:
        "../../../../../../coverage/libraries/mapping/engines/cesium/react/interactions",
      provider: "v8",
    },
  },
});
