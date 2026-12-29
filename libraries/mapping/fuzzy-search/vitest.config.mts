import { defineConfig } from "vitest/config";

import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: "../../../node_modules/.vite/libraries/mapping/fuzzy-search",
  resolve: { tsconfigPaths: true },
  plugins: [rootTsconfigPaths()],
  test: {
    environment: "node",
    include: ["src/**/*.spec.{ts,tsx}"],
    reporters: ["default"],
  },
});
