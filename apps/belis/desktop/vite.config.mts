/// <reference types='vitest' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { comlink } from 'vite-plugin-comlink';
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from '../../../scripts/vite/root-tsconfig-paths';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/apps/belis/desktop',

  server: {
    port: 4200,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    fs: {
      allow: ['../../..'],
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
    // Worker chunks code-split through the MapLibre engine; iife workers cannot.
    format: "es" as const,
    plugins: () => [rootTsconfigPaths(), comlink()],
  },

  build: {
    outDir: '../../../dist/apps/belis/desktop',
    emptyOutDir: true,
    reportCompressedSize: true,
    target: 'es2022',
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  optimizeDeps: {
    include: ['maplibre-gl'],
    esbuildOptions: {
      target: 'es2022',
    },
  },

  esbuild: {
    supported: {
      'class-static-field': true,
    },
  },

  define: {
    'import.meta.vitest': undefined,
  },

});
