import type { Temporal as TemporalPolyfill } from "@js-temporal/polyfill";

export type TemporalApi = typeof TemporalPolyfill;

/**
 * Temporal for the shared date code: the browser's own API where it has one
 * (Chrome 144+, Firefox 139+), the polyfill elsewhere (Safari as of 12/2026).
 *
 * The polyfill (~150 KB with jsbi) is not imported statically, so browsers
 * with native Temporal never download it. Browsers without it need
 * `ensureTemporal()` to have resolved before any code calls `getTemporal()`;
 * apps start it during boot, lazy features await it before they load.
 * The polyfill is kept here and never installed as a global.
 */
let polyfill: TemporalApi | undefined;
let loading: Promise<void> | undefined;

const nativeTemporal = (): TemporalApi | undefined =>
  (globalThis as typeof globalThis & { Temporal?: TemporalApi }).Temporal;

export const ensureTemporal = (): Promise<void> => {
  if (nativeTemporal() || polyfill) return Promise.resolve();
  loading ??= import("@js-temporal/polyfill").then(
    (module) => {
      polyfill = module.Temporal;
    },
    (error: unknown) => {
      // a later call may try again, e.g. after a network hiccup
      loading = undefined;
      throw error;
    }
  );
  return loading;
};

export const getTemporal = (): TemporalApi => {
  const temporal = nativeTemporal() ?? polyfill;
  if (!temporal) {
    throw new Error(
      "Temporal is not available yet: await ensureTemporal() from @carma-commons/utils/temporal first"
    );
  }
  return temporal;
};
