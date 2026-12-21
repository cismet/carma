import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

type WebServer = {
  command: string;
  url: string;
  reuseExistingServer: boolean;
  timeout: number;
};

const findWorkspaceRoot = (from: string): string => {
  let dir = resolve(from);
  while (!existsSync(join(dir, "nx.json"))) {
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`[e2e] no nx.json above ${from}`);
    }
    dir = parent;
  }
  return dir;
};

/**
 * The web server an E2E config starts.
 *
 * By default this is the config's own dev server command. With
 * `E2E_DIST_DIR` set (the deploy workflow does this), the tests run against
 * that built app folder instead, served by `scripts/e2e/serve-dist.mjs` on the
 * same port. The dev server never bundles, so production-only failures (chunk
 * order, minification) only show up this way. `E2E_BASE_URL` passes the
 * absolute `--base` of the build so the server can map it back to "/".
 */
export const appWebServer = (devServer: WebServer): WebServer => {
  const distDir = process.env["E2E_DIST_DIR"];
  if (!distDir) {
    return devServer;
  }
  const port = new URL(devServer.url).port;
  const root = findWorkspaceRoot(process.cwd());
  const script = join(root, "scripts/e2e/serve-dist.mjs");
  return {
    ...devServer,
    command: `node "${script}" "${resolve(root, distDir)}" ${port}`,
    timeout: 30_000,
  };
};
