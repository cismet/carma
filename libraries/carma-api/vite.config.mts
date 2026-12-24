/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import { rootTsconfigPaths } from "../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../node_modules/.vite/libraries/carma-api",
  plugins: [rootTsconfigPaths()],
  test: {
    environment: "node",
    include: ["src/**/*.spec.ts"],
  },
});
