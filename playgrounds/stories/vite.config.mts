/// <reference types='vitest/config' />
import { nxCopyAssetsPlugin } from "@nx/vite/plugins/nx-copy-assets.plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import { localInvestigationData } from "../pointcloud-stories/vite.config.mts";
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { rootTsconfigPaths } from "../../scripts/vite/root-tsconfig-paths";
const CESIUM_PATHNAME = "__cesium__";
const THREE_DRACO_PATHNAME = "__three_draco__";

export default defineConfig(({ mode }) => ({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: "../../node_modules/.vite/playgrounds/stories",
  base: process.env.BASE_URL || "/",
  // Work around Storybook + Vite preview stalls around `/sb-preview/runtime.js`.
  // See storybookjs/storybook#25256 for background.
  assetsInclude: ["/sb-preview/runtime.js"],
  server: {
    proxy: {
      "/__wupp_terrain__": {
        target: "https://cesium-wupp-terrain.cismet.de",
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/__wupp_terrain__/, ""),
      },
      "/__wupp_3d__": {
        target: "https://wupp-3d-data.cismet.de",
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/__wupp_3d__/, ""),
      },
    },
  },
  plugins: [rootTsconfigPaths(), react(), nxCopyAssetsPlugin(["*.md"]), localInvestigationData(mode), viteStaticCopy({
      targets: [
        {
          src: "../../node_modules/cesium/Build/Cesium/*",
          dest: CESIUM_PATHNAME,
        },
        {
          src: "../../node_modules/three/examples/jsm/libs/draco/*",
          dest: THREE_DRACO_PATHNAME,
        },
      ],
      silent: false,
    }), nxReadySignal()],
  worker: {
    format: "es",
    plugins: () => [rootTsconfigPaths()],
  },
  build: {
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  optimizeDeps: {
    include: ["cesium"],
  },
}));
