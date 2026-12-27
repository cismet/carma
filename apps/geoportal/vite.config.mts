/// <reference types='vitest/config' />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { inlineHtmlScripts } from "../../scripts/vite/inline-html-scripts";
import { rootTsconfigPaths } from "../../scripts/vite/root-tsconfig-paths";
import { carmaApiJson } from "../../libraries/carma-api/vite-plugin-api-json";
import { addonApiFunctions } from "../../libraries/mapping/addons/src/lib/addon-api";

// Vendor chunks by load priority for better initial load and caching.
const vendorChunks: Record<string, string[]> = {
  'vendor-react-core': [
    'react',
    'react-dom',
    'react-redux',
    '@reduxjs/toolkit',
    'redux-persist',
    'localforage',
    'react-router-dom'
  ],
  'vendor-ui': ['antd', '@ant-design/icons'],
  'vendor-ui-icons': [
    '@fortawesome/react-fontawesome',
    '@fortawesome/fontawesome-svg-core',
    '@fortawesome/free-solid-svg-icons',
    '@fortawesome/free-regular-svg-icons',
  ],
  'vendor-leaflet': [
    'leaflet',
    'react-leaflet',
    'leaflet-draw',
    'leaflet-editable',
  ],
  'vendor-cismap': ['react-cismap'],
  'vendor-maplibre': ['maplibre-gl'],
};

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../node_modules/.vite/apps/geoportal",

  // @excalidraw/excalidraw's entry reads process.env, which the browser has not
  define: {
    "process.env.IS_PREACT": JSON.stringify("true"),
  },

  server: {
    port: 4200,
    // localhost unless CARMA_DEV_HOST is set (e.g. CARMA_DEV_HOST=0.0.0.0 for LAN access)
    host: process.env.CARMA_DEV_HOST || "localhost",
    allowedHosts: ["localhost", "flexo.kg6.cismet.de"],
    fs: {
      allow: ["../.."],
    },
  },

  preview: {
    port: 4300,
    host: "localhost",
    cors: true,
  },

  plugins: [
    rootTsconfigPaths(),
    inlineHtmlScripts(),
    react(),
    nxReadySignal(),
    // the app's API description, read by the MCP server that makes the AI's tools
    carmaApiJson(addonApiFunctions),
  ],

  worker: {
    // Module workers need ES output for their dynamically imported chunks.
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },

  build: {
    outDir: "../../dist/apps/geoportal",
    reportCompressedSize: true,
    // 'hidden' generates sourcemaps but doesn't reference them in bundle
    sourcemap: process.env.NODE_ENV === 'production' ? 'hidden' : true,
    // Disable minification in development for readable stack traces
    minify: process.env.NODE_ENV === 'production' ? 'esbuild' : false,
    // Reduce memory pressure during build
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      output: {
        // Optimize chunks by load priority for better initial load & caching
        // Rolldown has no object form of manualChunks; each vendor chunk is a
        // codeSplitting group matching the listed packages in node_modules.
        codeSplitting: {
          groups: Object.entries(vendorChunks).map(([name, packages]) => ({
            name,
            test: new RegExp(
              `[\\\\/]node_modules[\\\\/](${packages
                .map((p) => p.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))
                .join("|")})[\\\\/]`
            ),
          })),
        },
        // Run module bodies in source import order. Without it Rolldown runs
        // leaflet-draw (a plain script that reads the global L) at the top of
        // vendor-leaflet, before the lazily wrapped CommonJS leaflet has set
        // window.L: "L is not defined" and the whole UI fails to mount.
        strictExecutionOrder: true,
        // Exclude vendor chunks from sourcemaps to save memory
        sourcemapExcludeSources: true,
        sourcemapIgnoreList: (relativeSourcePath) => {
          // Exclude node_modules from sourcemaps, except the ones we debug into
          return relativeSourcePath.includes('node_modules') &&
                 !relativeSourcePath.includes('node_modules/leaflet') &&
                 !relativeSourcePath.includes('node_modules/react-cismap');
        },
      },
    },
  },

  test: {
    globals: true,
    cache: {
      dir: "../../node_modules/.vitest",
    },
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.spec.{ts,tsx}"],

    reporters: ["default"],
    coverage: {
      reportsDirectory: "../../coverage/apps/geoportal",
      provider: "v8",
    },
  },
});
