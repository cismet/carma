/// <reference types='vitest/config' />
import path from 'path';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../../scripts/vite/root-tsconfig-paths";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/envirometrics/wuppertal/floodingmap',

  // @excalidraw/excalidraw's entry reads process.env, which the browser has not
  define: {
    'process.env.IS_PREACT': JSON.stringify('true'),
  },

  server: {
    port: 4200,
    host: 'localhost',
    fs: {
      allow: [
        path.resolve(__dirname, './'), // Allow project root
        path.resolve(__dirname, '../../..'), // Adjust this to include any necessary directories
      ],
    },
  },

  preview: {
    port: 4300,
    host: 'localhost',
  },

  plugins: [rootTsconfigPaths(), react(), nxReadySignal()],

  worker: {
    // Module workers need ES output for their dynamically imported chunks,
    // and the path aliases they import need the tsconfig paths plugin.
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  build: {
    outDir: '../../../dist/envirometrics/wuppertal/floodingmap',
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  test: {
    globals: true,
    cache: {
      dir: '../../../node_modules/.vitest',
    },
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],

    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/envirometrics/wuppertal/floodingmap',
      provider: 'v8',
    },
  },
});
