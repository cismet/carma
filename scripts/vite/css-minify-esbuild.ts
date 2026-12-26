// Minifies CSS with esbuild instead of Vite 8's default, Lightning CSS.
//
// Lightning CSS 1.33 drops a rule with `!important` when a later rule with the
// same selector sets the same properties without it. App overrides of
// bootstrap, antd or leaflet that are bundled before the library's CSS vanish
// that way, in production builds only.

import type { Plugin } from "vite";

export function cssMinifyEsbuild(): Plugin {
  return {
    name: "carma:css-minify-esbuild",
    apply: "build",
    config({ build }) {
      // Keep an app's own choice, and no minified CSS in an unminified build.
      // `vite build --minify false` arrives here as the string "false".
      if (build?.cssMinify !== undefined) return;
      if (String(build?.minify) === "false") return;
      return { build: { cssMinify: "esbuild" } };
    },
  };
}
