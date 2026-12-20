/// <reference types='vitest/config' />
import * as path from 'path';

import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import { rootTsconfigPaths } from '../../../../scripts/vite/root-tsconfig-paths';
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../../../node_modules/.vite/libraries/mapping/engines/maplibre',

  plugins: [rootTsconfigPaths(), dts({
      entryRoot: 'src',
      tsconfigPath: path.join(__dirname, 'tsconfig.lib.json'),
    })],

  worker: {
    // The diagnostics, hierarchy and terrain workers are module workers and
    // code-split, which rules out the default iife output. The geoportal and
    // stories configs already set this for the same reason.
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  // Only Vitest starts a server for this library. It inlines meshoptimizer's
  // *.module.js files (ESM in a package without "type": "module"), and since
  // Vite 6 a file is only read when it lies inside server.fs.allow. The default
  // stops at this library's package.json, so the root node_modules is denied.
  server: {
    fs: {
      allow: [
        __dirname,
        path.resolve(__dirname, '../../../../node_modules/meshoptimizer'),
      ],
    },
  },

  // Configuration for building your library.
  // See: https://vitejs.dev/guide/build.html#library-mode
  build: {
    outDir: '../../../../dist/libraries/mapping/engines/maplibre',
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: 'src/index.ts',
      name: 'carma-map-engines-maplibre',
      fileName: 'index',
      formats: ['es', 'cjs'],
    },
    rolldownOptions: {
      external: [],
    },
  },

  test: {
    globals: true,
    cache: {
      dir: '../../../../node_modules/.vitest',
    },
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],

    reporters: ['default'],
    coverage: {
      reportsDirectory:
        '../../../../coverage/libraries/mapping/engines/maplibre',
      provider: 'v8',
    },
  },
});
