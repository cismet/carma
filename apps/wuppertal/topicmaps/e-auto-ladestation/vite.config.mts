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
  cacheDir: '../../../../node_modules/.vite/apps/wuppertal/topicmaps/e-auto-ladestation',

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

  // Uncomment this if you are using workers.
  // worker: {
  //  plugins: [ nxViteTsPaths() ],
  // },

  build: {
    outDir: '../../../../dist/apps/wuppertal/topicmaps/e-auto-ladestation',
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },

  define: {
    'import.meta.vitest': undefined,
  },
});
