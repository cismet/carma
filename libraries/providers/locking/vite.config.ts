import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../node_modules/.vite/libraries/providers/locking",
  plugins: [react()],
  build: {
    lib: {
      entry: "src/index.ts",
      name: "locking",
      formats: ["es"],
      fileName: () => "index.js",
    },
    outDir: "../../../dist/libraries/providers/locking",
    emptyOutDir: true,
    rolldownOptions: {
      external: [
        /^react(\/.*)?$/,
        /^react-dom(\/.*)?$/,
        /^antd(\/.*)?$/,
        "localforage",
        "ua-parser-js",
      ],
    },
  },
});
