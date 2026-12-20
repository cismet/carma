import type { StorybookConfig } from "@storybook/react-vite";
import { mergeConfig, type UserConfig } from "vite";

// These options were migrated by @nx/storybook:convert-to-inferred from the project.json file.
const configValues = { default: {}, ci: {} };

// Determine the correct configValue to use based on the configuration
const nxConfiguration = process.env.NX_TASK_TARGET_CONFIGURATION ?? "default";

const options = {
  ...configValues.default,
  ...(configValues[nxConfiguration] ?? {}),
};

const REACT_ERROR_BOUNDARY_ESM_ID =
  "react-error-boundary/dist/react-error-boundary.esm.js";

const config: StorybookConfig = {
  stories: [
    "../src/**/*.stories.@(ts|tsx)",
    "../src/**/*.@(mdx)",
    "../../pointcloud-stories/src/**/*.stories.@(ts|tsx)",
    "../../pointcloud-stories/src/**/*.mdx",
  ],
  addons: ["@storybook/addon-essentials", "@storybook/addon-interactions"],
  framework: {
    name: "@storybook/react-vite",
    options: {
      builder: {
        viteConfigPath: "./vite.config.mts",
      },
    },
  },
  async viteFinal(baseConfig) {
    const proxyConfig: UserConfig = {
      build: {
        rollupOptions: {
          onwarn(warning, warn) {
            const isIgnoredReactErrorBoundaryClientDirectiveWarning =
              warning.code === "MODULE_LEVEL_DIRECTIVE" &&
              typeof warning.id === "string" &&
              warning.id.includes(REACT_ERROR_BOUNDARY_ESM_ID) &&
              typeof warning.message === "string" &&
              warning.message.includes('"use client"');

            if (isIgnoredReactErrorBoundaryClientDirectiveWarning) {
              return;
            }

            warn(warning);
          },
        },
      },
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
          "/__wupp_festpunkte__": {
            target: "https://wupp-3d-data.cismet.de",
            changeOrigin: true,
            secure: true,
            rewrite: (path) => path.replace(/^\/__wupp_festpunkte__/, ""),
          },
        },
      },
    };

    if (process.env.BASE_URL) {
      proxyConfig.base = process.env.BASE_URL;
    }

    return mergeConfig(baseConfig, proxyConfig);
  },
};

export default config;

// To customize your Vite configuration you can use the viteFinal field.
// Check https://storybook.js.org/docs/react/builders/vite#configuration
// and https://nx.dev/recipes/storybook/custom-builder-configs
