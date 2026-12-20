import { defineConfig } from "vitest/config";
import dts from "vite-plugin-dts";
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/libraries/commons/worker-scaling",
  plugins: [rootTsconfigPaths(), dts({ entryRoot: "src", tsconfigPath: `${__dirname}/tsconfig.lib.json` })],
  build: {
    outDir: "../../../dist/libraries/commons/worker-scaling",
    lib: { entry: "src/index.ts", name: "worker-scaling", fileName: "index", formats: ["es"] },
  },
  test: { environment: "node", include: ["src/**/*.spec.ts"], reporters: ["default"] },
});
