/// <reference types='vitest' />
import path from 'path';

import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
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

  plugins: [react(), nxViteTsPaths()],

  // maplibre-gl turns functions into worker code; esbuild must leave class
  // fields alone, or the workers call a `__publicField` helper they lack
  optimizeDeps: {
    esbuildOptions: {
      target: "es2022",
      supported: {
        "class-field": true,
        "class-static-field": true,
      },
    },
  },

  esbuild: {
    supported: {
      "class-field": true,
      "class-static-field": true,
    },
  },

  worker: {
    // Module workers need ES output for their dynamically imported chunks,
    // and the path aliases they import need the tsconfig paths plugin.
    format: "es",
    plugins: () => [nxViteTsPaths()],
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
