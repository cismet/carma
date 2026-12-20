import { defineConfig } from "vite";
import { rootTsconfigPaths } from "../../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../../node_modules/.vite/libraries/commons/ui/components",
  plugins: [rootTsconfigPaths()],
  build: {
    lib: {
      entry: "src/index.ts",
      name: "commons-ui-components",
      formats: ["es"],
      fileName: () => "index.js",
    },
    outDir: "../../../../dist/libraries/commons/ui/components",
    emptyOutDir: true,
    rolldownOptions: {
      external: [/^react(\/.*)?$/, /^react-dom(\/.*)?$/, /^@carma.*/],
    },
  },
});
