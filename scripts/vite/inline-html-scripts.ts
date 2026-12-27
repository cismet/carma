// Bundles a TypeScript module into the html itself, for code that has to run
// before any request for a script has been answered:
//
//   <script data-inline="src/boot/first-paint.ts"></script>
//
// The path is relative to the app. The module is bundled with everything it
// imports into one classic script, so it should import next to nothing. Html
// and css files imported with `?raw` come in as text without line breaks.

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { build, transform, type Plugin as EsbuildPlugin } from "esbuild";
import type { Plugin } from "vite";

const workspaceRoot = path.resolve(__dirname, "../..");
const INLINE_SCRIPT = /<script data-inline="([^"]+)"><\/script>/g;

const rawImports: EsbuildPlugin = {
  name: "raw-imports",
  setup(builder) {
    builder.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, "")),
      namespace: "raw",
    }));
    builder.onLoad({ filter: /.*/, namespace: "raw" }, async (args) => {
      const text = await fs.readFile(args.path, "utf8");
      const contents = args.path.endsWith(".css")
        ? (await transform(text, { loader: "css", minify: true })).code
        : text.replace(/>\s+</g, "><").replace(/\s+/g, " ");
      return { contents: contents.trim(), loader: "text" };
    });
  },
};

export const inlineHtmlScripts = (): Plugin => {
  let root = process.cwd();
  return {
    name: "carma-inline-html-scripts",
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml: {
      order: "pre",
      async handler(html) {
        let result = html;
        for (const [tag, source] of html.matchAll(INLINE_SCRIPT)) {
          const { outputFiles } = await build({
            entryPoints: [path.resolve(root, source)],
            bundle: true,
            write: false,
            format: "iife",
            minify: true,
            target: "es2020",
            legalComments: "none",
            plugins: [rawImports],
            tsconfig: path.join(workspaceRoot, "tsconfig.base.json"),
          });
          // a closing tag inside a string would end the script early
          const code = outputFiles[0].text
            .trim()
            .replace(/<\/script/gi, "<\\/script");
          result = result.replace(tag, () => `<script>${code}</script>`);
        }
        return result;
      },
    },
  };
};
