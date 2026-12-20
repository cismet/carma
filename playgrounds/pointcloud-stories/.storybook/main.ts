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

const config: StorybookConfig = {
  stories: ["../src/**/*.stories.@(ts|tsx)", "../src/**/*.mdx"],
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
      server: {
        proxy: {
          "/__wupp_terrain__": {
            target: "https://cesium-wupp-terrain.cismet.de",
            changeOrigin: true,
            secure: true,
            rewrite: (path) => path.replace(/^\/__wupp_terrain__/, ""),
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
    return mergeConfig(baseConfig, proxyConfig);
  },
};

export default config;
