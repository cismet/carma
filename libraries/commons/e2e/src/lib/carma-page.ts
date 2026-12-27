import type { Page } from "@playwright/test";

/** Input and output of API functions by name, e.g. `CoreApiCalls` */
type Calls = Record<string, { input: unknown; output: unknown }>;

/** `[input]`, or nothing where the function takes no input or only optional */
type InputArgument<Input> = Record<string, never> extends Input
  ? [input?: Input]
  : [input: Input];

/** The carma API of a page, called from the test. */
export type CarmaPage<Functions extends Calls = Calls> = {
  /**
   * `carma.call` in the page. Rejects with the message of the `CarmaApiError`
   * when the page refuses the call.
   */
  call<Name extends keyof Functions & string>(
    name: Name,
    ...input: InputArgument<Functions[Name]["input"]>
  ): Promise<Functions[Name]["output"]>;
};

export type CarmaPageOptions = {
  /**
   * How long the app may take until its map answers, in ms. The default fits
   * into Playwright's 30 s per test, so a failure still says what was missing.
   */
  timeout?: number;
};

type WindowWithCarma = {
  carma?: {
    call?: (name: string, input?: unknown) => Promise<unknown>;
    mapping2D?: { getPosition?: () => unknown };
  };
};

/**
 * Waits until the page has its carma API and a map that answers, then returns
 * a handle to call the API with: set up by calling, check by calling, and
 * click only what the test is about.
 *
 * ```ts
 * const twin = await carmaPage<CoreApiCalls>(page);
 * await twin.call("mapping2D.flyTo", { lat: 51.2565, lng: 7.1495, zoom: 16 });
 * ```
 *
 * The function types come in as a parameter, not as an import: every e2e
 * project uses this library, and an import would make each of them depend on
 * the API package.
 *
 * The page has to set `window.carma`. The geoportal does on dev servers and in
 * builds on localhost, the dev deployment and PR previews, not on live.
 */
export const carmaPage = async <Functions extends Calls = Calls>(
  page: Page,
  { timeout = 25_000 }: CarmaPageOptions = {}
): Promise<CarmaPage<Functions>> => {
  try {
    // Not through `call`: it answers with a promise, and waitForFunction takes
    // a promise for a yes.
    await page.waitForFunction(
      () => {
        const { carma } = window as unknown as WindowWithCarma;
        return !!carma?.call && !!carma.mapping2D?.getPosition?.();
      },
      undefined,
      { timeout }
    );
  } catch (cause) {
    const hasApi = await page
      .evaluate(() => !!(window as unknown as WindowWithCarma).carma?.call)
      .catch(() => false);
    throw new Error(
      hasApi
        ? `[e2e] the carma API is there, but no map answered within ${timeout} ms`
        : `[e2e] no window.carma within ${timeout} ms; this page does not set it (the live app never does)`,
      { cause }
    );
  }

  return {
    call: (name, ...[input]) =>
      page.evaluate(
        ([functionName, argument]) => {
          const call = (window as unknown as WindowWithCarma).carma?.call;
          if (!call) throw new Error("window.carma is gone");
          return call(functionName as string, argument);
        },
        [name, input] as const
      ) as Promise<never>,
  };
};
