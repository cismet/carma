/// <reference types='vitest/config' />
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import * as path from 'path';
import { rootTsconfigPaths } from '../../../scripts/vite/root-tsconfig-paths';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/libraries/mapping/core',

  plugins: [rootTsconfigPaths(), dts({
      entryRoot: 'src',
      tsconfigPath: path.join(__dirname, 'tsconfig.lib.json'),
    })],

  worker: {
    // This project bundles the maplibre engine source, whose module workers
    // code-split; the default iife worker output cannot express that.
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  build: {
    outDir: '../../../dist/libraries/mapping/core',
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: 'src/index.ts',
      name: 'mapping-core',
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
      dir: '../../../node_modules/.vitest',
    },
    environment: 'node',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libraries/mapping/core',
      provider: 'v8',
    },
  },
});
