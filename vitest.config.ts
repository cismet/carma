import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "**/*/vite.config.mts",
      "**/*/vitest.config.ts",
      "!vitest.config.ts",
    ],
  },
});
