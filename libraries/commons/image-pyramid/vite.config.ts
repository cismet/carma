/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/libraries/commons/image-pyramid",
  plugins: [react()],
  test: { globals: true, environment: "node", include: ["src/**/*.{test,spec}.{ts,tsx}"], reporters: ["default"], coverage: { reportsDirectory: "../../../coverage/libraries/commons/image-pyramid", provider: "v8" } },
});
