import type { BrowserContext } from "@playwright/test";

import { recordingPath } from "./recordings";

/**
 * Hosts that are never recorded and never replayed: their requests are
 * aborted in both modes, so a test run sends no analytics hits.
 */
export const ANALYTICS_HOSTS = ["wupptomo.cismet.de"];

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Every http(s) request that does not go to the local dev server and not to
 * an analytics host. These are the requests a recording holds.
 */
const externalUrlPattern = (excludedHosts: string[]) =>
  new RegExp(
    `^https?://(?!(?:localhost|127\\.0\\.0\\.1|${excludedHosts
      .map(escapeRegExp)
      .join("|")})(?::\\d+)?/)`
  );

const analyticsUrlPattern = (hosts: string[]) =>
  new RegExp(`^https?://(?:${hosts.map(escapeRegExp).join("|")})(?::\\d+)?/`);

export const isRecordMode = () => process.env["E2E_RECORD"] === "1";

export type RecordedNetworkOptions = {
  /** Folder holding the recordings, e.g. `<e2e project>/recordings`. */
  dir: string;
  /** Recording name; the file is `<dir>/<name>.har` while recording. */
  name: string;
  /** Manifest that maps the name to its published, hashed file. */
  manifestPath: string;
  /** Hosts to abort instead of record; defaults to {@link ANALYTICS_HOSTS}. */
  abortHosts?: string[];
  /**
   * External URLs to abort in both modes, never recorded and never listed by
   * `unmatched()`. Only for requests the spec says nothing about and whose
   * number depends on the speed of the machine.
   */
  abortUrls?: RegExp;
};

export type RecordedNetwork = {
  /** `"record"` when `E2E_RECORD=1`, otherwise `"replay"`. */
  mode: "record" | "replay";
  /** Path of the HAR that is written (record) or read (replay). */
  harPath: string;
  /**
   * External URLs the replay had no recording for. They were aborted, never
   * sent to the network. Always empty in record mode.
   */
  unmatched(): string[];
};

/**
 * Routes every external request of `context` through a HAR file.
 *
 * - `E2E_RECORD=1`: requests go to the real services and are written into
 *   `<dir>/<name>.har` (bodies embedded) when the context closes.
 * - otherwise: requests are answered from the recording. A request the
 *   recording does not hold is aborted and listed by `unmatched()`, so a
 *   stale recording shows up as missing URLs, never as a live request.
 *
 * Call before the first navigation.
 *
 * Plain `.har` with embedded bodies, not Playwright's `.zip` variant: the zip
 * reader bundled with Playwright 1.50 stalls on larger entries under Node 26,
 * so replayed tiles and JSON never arrived.
 */
export async function useRecordedNetwork(
  context: BrowserContext,
  options: RecordedNetworkOptions
): Promise<RecordedNetwork> {
  const abortHosts = options.abortHosts ?? ANALYTICS_HOSTS;
  const external = externalUrlPattern(abortHosts);
  const unmatched: string[] = [];
  const mode = isRecordMode() ? "record" : "replay";
  const harPath = recordingPath(
    options.manifestPath,
    options.dir,
    options.name
  );

  if (mode === "record") {
    await context.routeFromHAR(harPath, {
      update: true,
      updateContent: "embed",
      updateMode: "minimal",
      url: external,
    });
  } else {
    // Routes run last-registered-first. A request the HAR does not hold
    // falls back from the HAR route to this one, which lists and aborts it.
    await context.route(external, async (route) => {
      unmatched.push(`${route.request().method()} ${route.request().url()}`);
      await route.abort("blockedbyclient");
    });
    await context.routeFromHAR(harPath, {
      update: false,
      notFound: "fallback",
      url: external,
    });
  }

  if (abortHosts.length > 0) {
    await context.route(analyticsUrlPattern(abortHosts), (route) =>
      route.abort("blockedbyclient")
    );
  }

  if (options.abortUrls) {
    await context.route(options.abortUrls, (route) =>
      route.abort("blockedbyclient")
    );
  }

  return {
    mode,
    harPath,
    unmatched: () => [...unmatched],
  };
}
