/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/libraries/commons/image-pyramid",
  plugins: [rootTsconfigPaths(), react()],
  test: { globals: true, environment: "node", include: ["src/**/*.{test,spec}.{ts,tsx}"], reporters: ["default"], coverage: { reportsDirectory: "../../../coverage/libraries/commons/image-pyramid", provider: "v8" } },
});
