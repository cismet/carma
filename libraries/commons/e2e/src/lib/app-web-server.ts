import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

type WebServer = {
  command: string;
  url: string;
  reuseExistingServer: boolean;
  timeout: number;
  gracefulShutdown?: { signal: "SIGINT" | "SIGTERM"; timeout: number };
};

/**
 * How a local run ends the dev server.
 *
 * Playwright's default is a `SIGKILL` to the process group of the command.
 * Since Nx 24 `nx serve` runs Vite in a process group of its own, so that kill
 * ends nx but not Vite: Vite stays on the port, and the next run stops with
 * "http://localhost:<port> is already used". A `SIGTERM` first lets nx end its
 * task; the `SIGKILL` follows only if nx has not left within the timeout.
 */
const DEV_SERVER_SHUTDOWN = { signal: "SIGTERM", timeout: 10_000 } as const;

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
 * The configs start their app with `nx dev`, not `nx serve`. Both run the same
 * Vite command, but since Nx 24 a task that already runs in another process of
 * the workspace is waited for instead of started again, whatever its port. Next
 * to a running `nx serve <app>`, a second one would never open the test port.
 * Vite 8 refuses a second dev server of the same app as well, so a local run
 * adds `--bypass-lock`; the two share Vite's cache, as they did before the lock.
 *
 * By default this is the config's own dev server command. With
 * `E2E_DIST_DIR` set (the deploy workflow does this), the tests run against
 * that built app folder instead, served by `scripts/e2e/serve-dist.mjs` on the
 * same port. The dev server never bundles, so production-only failures (chunk
 * order, minification) only show up this way. `E2E_BASE_URL` passes the
 * absolute `--base` of the build so the server can map it back to "/".
 *
 * Outside CI the dev server is ended with `DEV_SERVER_SHUTDOWN`. In CI the
 * runner ends with the job, so nothing changes there.
 */
export const appWebServer = (devServer: WebServer): WebServer => {
  const distDir = process.env["E2E_DIST_DIR"];
  if (!distDir) {
    return process.env["CI"]
      ? devServer
      : {
          gracefulShutdown: DEV_SERVER_SHUTDOWN,
          ...devServer,
          command: `${devServer.command} --bypass-lock`,
        };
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
