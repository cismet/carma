/// <reference types='vitest' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from '../../../scripts/vite/root-tsconfig-paths';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../../node_modules/.vite/apps/topicmaps/vorhabenkarte',

  server: {
    port: 4200,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    allowedHosts: ['localhost', 'flexo.kg6.cismet.de'],
    fs: {
      allow: ['../../..'],
    },
  },

  preview: {
    port: 4300,
    host: 'localhost',
    cors: true,
  },

  plugins: [rootTsconfigPaths(), react(), nxReadySignal()],

  // MapLibre builds its worker by stringifying its own chunk functions. With
  // the default esbuild target the dep pre-bundle injects a `__publicField`
  // helper into those functions, which then does not exist inside the worker
  // ("__publicField is not defined" on geojson sources). Native class fields
  // avoid the helper; same setup as ng-topicmap-playground.
  optimizeDeps: {
    include: ['maplibre-gl'],
    esbuildOptions: {
      target: 'es2022',
    },
  },

  esbuild: {
    supported: {
      'class-field': true,
      'class-static-field': true,
    },
  },

  // The maplibre engine ships module workers (tileset hierarchy) that import
  // workspace libs; same setup as the geoportal.
  worker: {
    format: 'es',
    plugins: () => [rootTsconfigPaths()],
  },

  build: {
    target: 'es2022',
    outDir: '../../../dist/apps/topicmaps/vorhabenkarte',
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  define: {
    'import.meta.vitest': undefined,
  },
  test: {
    globals: true,
    cache: {
      dir: '../../../node_modules/.vitest',
    },
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    includeSource: ['src/**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/apps/topicmaps/vorhabenkarte',
      provider: 'v8',
    },
  },
});
