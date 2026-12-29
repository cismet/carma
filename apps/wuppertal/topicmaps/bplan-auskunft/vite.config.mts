/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import dts from "vite-plugin-dts";
import react from '@vitejs/plugin-react'
import * as path from "path";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../../scripts/vite/root-tsconfig-paths";


export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../../../node_modules/.vite/apps/wuppertal/topicmaps/bplan-auskunft",

  server: {
    port: 4200,
    host: "localhost",
    fs: {
      allow: ["../../../.."],
    },
  },

  preview: {
    port: 4300,
    host: "localhost",
  },
  logLevel: "info",

  plugins: [rootTsconfigPaths(), react(), dts({
      entryRoot: "src",
      tsconfigPath: path.join(__dirname, "tsconfig.json"),
    }), nxReadySignal()],
  // Uncomment this if you are using workers.
  // worker: {
  //  plugins: [ nxViteTsPaths() ],
  // },

  build: {
    outDir: "../../../../dist/apps/wuppertal/topicmaps/bplan-auskunft",
    reportCompressedSize: true,
    commonjsOptions: {   },
    rolldownOptions: {
      logLevel: "info",
      // preserveSymlinks: true,
      //external: ["@carma-collab/wuppertal/bplan-auskunft"],
    },
  },

  define: {
    "import.meta.vitest": undefined,
  },

  test: {
    globals: true,
    cache: {
      dir: "../../../../node_modules/.vitest",
    },
    environment: "jsdom",
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    includeSource: ["src/**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    reporters: ["default"],
    coverage: {
      reportsDirectory: "../../../../coverage/apps/wuppertal/topicmaps/bplan-auskunft",
      provider: "v8",
    },
  },
});
