/// <reference types='vitest/config' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { comlink } from 'vite-plugin-comlink';
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from '../../../../scripts/vite/root-tsconfig-paths';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../../../node_modules/.vite/apps/wuppertal/belis/online',

  server: {
    port: 4200,
    host: 'localhost',
    fs: {
      allow: ['../../../..'],
    },
  },

  preview: {
    port: 4300,
    host: 'localhost',
  },


  plugins: [rootTsconfigPaths(), react(), comlink(), nxReadySignal()],

  // plugins: [
  //   react(), 
  //   nxViteTsPaths(), 
  //   comlink(),
  //   viteStaticCopy({
  //     targets: [
  //       {
  //         src: './src/service-worker.js',
  //         dest: './',
  //       },
  //     ],
  //   }),
  // ],

  // base: './',

  // Uncomment this if you are using workers.
  // worker: {
  //   plugins: () => [nxViteTsPaths()],
  // },

  // Uncomment this if you are using workers.
  worker: {
    plugins: () => [rootTsconfigPaths(), comlink()],
  },

  build: {
    outDir: '../../../../dist/apps/wuppertal/belis/online',
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  define: {
    'import.meta.vitest': undefined,
  },

});
