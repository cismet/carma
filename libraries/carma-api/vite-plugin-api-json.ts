import type { Plugin } from "vite";

import { describeApi, type ApiFunctionDescription } from "./src/lib/api";
import { coreApiFunctions } from "./src/lib/core-api";

const FILE_NAME = "api.json";

/**
 * Puts the app's carma API description next to its `index.html` as
 * `api.json`: served by the dev server, written into the build. A program
 * that works with the app without opening it (the MCP server that generates
 * the AI's tools) reads the API from there.
 *
 * `more` are the functions the app has besides the core ones, e.g. those of
 * its addons. The Vite config imports them, so their file may only reach zod
 * and relative files at runtime.
 */
export const carmaApiJson = (
  more: readonly ApiFunctionDescription[] = []
): Plugin => {
  const source = () =>
    `${JSON.stringify(describeApi([...coreApiFunctions, ...more]), null, 2)}\n`;
  return {
    name: "carma-api-json",
    configureServer(server) {
      const path = `${server.config.base.replace(/\/$/, "")}/${FILE_NAME}`;
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] !== path) {
          next();
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.end(source());
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: FILE_NAME, source: source() });
    },
  };
};
