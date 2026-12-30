// Resolves imports through the `paths` of the root tsconfig.base.json for
// every importer, the way `nxViteTsPaths()` did before Nx 24 turned it into a
// no-op stub.
//
// Vite 8's native `resolve.tsconfigPaths` uses the tsconfig closest to the
// importing file. Files inside the collaboration and cage submodules have
// their own tsconfig without the carma aliases, so their `@carma-*` imports
// fail to resolve there. This plugin keeps the workspace-wide aliases working
// for them.
//
// Every vite config loads this helper, so it also brings the workspace-wide CSS
// minifier setting (css-minify-esbuild.ts) and the dev server's log of errors
// (dev-log.ts).

import { existsSync } from "node:fs";
import * as path from "node:path";
import ts from "typescript";
import type { Plugin } from "vite";
import { cssMinifyEsbuild } from "./css-minify-esbuild";
import { devLog } from "./dev-log";

type PathRule = {
  prefix: string;
  suffix: string;
  wildcard: boolean;
  targets: string[];
};

const workspaceRoot = path.resolve(__dirname, "../..");

const readRules = (): PathRule[] => {
  const file = path.join(workspaceRoot, "tsconfig.base.json");
  const { config, error } = ts.readConfigFile(file, ts.sys.readFile);
  if (error) {
    throw new Error(
      `[root-tsconfig-paths] cannot read ${file}: ${ts.flattenDiagnosticMessageText(
        error.messageText,
        "\n"
      )}`
    );
  }
  const options = config.compilerOptions ?? {};
  const baseUrl = path.resolve(workspaceRoot, options.baseUrl ?? ".");
  const paths: Record<string, string[]> = options.paths ?? {};

  const rules = Object.entries(paths).map(([key, targets]) => {
    const star = key.indexOf("*");
    return {
      prefix: star === -1 ? key : key.slice(0, star),
      suffix: star === -1 ? "" : key.slice(star + 1),
      wildcard: star !== -1,
      targets: targets.map((target) => path.resolve(baseUrl, target)),
    };
  });

  // TypeScript order: exact keys first, then the longest wildcard prefix.
  return rules.sort((a, b) => {
    if (a.wildcard !== b.wildcard) return a.wildcard ? 1 : -1;
    return b.prefix.length - a.prefix.length;
  });
};

const candidatesFor = (rules: PathRule[], source: string): string[] => {
  for (const rule of rules) {
    if (!rule.wildcard) {
      if (source === rule.prefix) return rule.targets;
      continue;
    }
    if (
      source.length > rule.prefix.length + rule.suffix.length &&
      source.startsWith(rule.prefix) &&
      source.endsWith(rule.suffix)
    ) {
      const match = source.slice(
        rule.prefix.length,
        source.length - rule.suffix.length
      );
      return rule.targets.map((target) => target.replace("*", match));
    }
  }
  return [];
};

export function rootTsconfigPaths(): Plugin[] {
  const rules = readRules();
  const paths: Plugin = {
    name: "carma:root-tsconfig-paths",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (source.startsWith(".") || path.isAbsolute(source)) return null;
      for (const candidate of candidatesFor(rules, source)) {
        if (!existsSync(candidate)) continue;
        const resolved = await this.resolve(candidate, importer, {
          ...options,
          skipSelf: true,
        });
        if (resolved) return resolved;
      }
      return null;
    },
  };
  return [paths, cssMinifyEsbuild(), devLog()];
}
