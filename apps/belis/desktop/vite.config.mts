/// <reference types='vitest' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { comlink } from 'vite-plugin-comlink';
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig({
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


  plugins: [react(), nxViteTsPaths(), comlink()],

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
    plugins: () => [nxViteTsPaths(), comlink()],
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
