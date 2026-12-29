/// <reference types='vitest/config' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from '../../../../scripts/vite/root-tsconfig-paths';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../../../node_modules/.vite/apps/wuppertal/lagis/desktop',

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

  plugins: [rootTsconfigPaths(), react(), nxReadySignal()],

  // @carma-mapping/engines/maplibre ships module workers that import through
  // the workspace path aliases, so the worker build needs the same resolver.
  worker: {
    // Module workers need ES output for their dynamically imported chunks.
    format: 'es',
    plugins: () => [rootTsconfigPaths()],
  },

  optimizeDeps: {
    include: ['maplibre-gl'],
  },

  build: {
    outDir: '../../../../dist/apps/wuppertal/lagis/desktop',
    reportCompressedSize: true,
    target: 'es2022',
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  test: {
    globals: true,
    cache: {
      dir: '../../../../node_modules/.vitest',
    },
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],

    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../../coverage/apps/wuppertal/lagis/desktop',
      provider: 'v8',
    },
  },
});
