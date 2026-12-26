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
  cacheDir: '../../../../node_modules/.vite/libraries/commons/camera/model',

  plugins: [rootTsconfigPaths(), dts({
      entryRoot: 'src',
      tsconfigPath: path.join(__dirname, 'tsconfig.lib.json'),
    })],

  build: {
    outDir: '../../../../dist/libraries/commons/camera/model',
    reportCompressedSize: true,
    sourcemap: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: 'src/index.ts',
      name: 'cameraModel',
      fileName: 'index',
      formats: ['es'],
    },
    rolldownOptions: {
      external: [],
    },
  },
});
