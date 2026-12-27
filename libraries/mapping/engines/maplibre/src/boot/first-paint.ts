/**
 * What a page shows before any of its bundles has loaded: the picture of the
 * map as it looked last time (`last-frame.ts` stores it) and the controls as
 * they looked last time (`ui-shell.ts` stores them), greyed out because they
 * do nothing yet.
 *
 * `showFirstPaint` runs as an inline script in the page's html, so this module
 * may import nothing: every byte is part of the document. The entry and the
 * app find what it put on screen through `getFirstPaint`.
 *
 * Both are only stand-ins. The app map takes over from the picture once it
 * shows the same (`handOverBootMap`), the app's own controls replace the shell
 * when they are mounted (`releaseUiShell`).
 */

export interface FirstPaintOptions {
  /** app-scoped name of the Cache API store holding the map pictures */
  pictureCache: string;
  /** app-scoped localStorage key of the controls; the route is appended */
  shellKey: string;
  /** routes that show neither, e.g. a projector output */
  skipRoutes?: string[];
  /** the controls of a first visit, before the app has stored its own */
  defaultShell?: Omit<StoredShell, "v" | "width"> & { routes: string[] };
}

/** the controls of a page as `ui-shell.ts` stores them */
export interface StoredShell {
  v: number;
  /** viewport width it was taken at; the layout differs between phone and desktop */
  width: number;
  html: string;
  css: string;
  /** inherited text styles of the page's body */
  hostStyle: string;
  /** what `rem` lengths refer to; the page's own stylesheet may load later */
  rootFontSize?: string;
}

export interface FirstPaint {
  /** resolves with the picture's element once it is decoded, null without one */
  picture: Promise<HTMLElement | null>;
  shell: { host: HTMLElement; content: HTMLElement } | null;
}

export const SHELL_VERSION = 1;
export const SHELL_ID = "carma-boot-shell";
const PICTURE_ID = "carma-last-frame";
/** below this width the controls are laid out for a phone */
const PHONE_MAX_WIDTH = 640;
/** the shell goes away on its own when the app never mounts its controls */
const SHELL_MAX_LIFETIME_MS = 20_000;

/**
 * What a control that cannot be used yet looks like. Important, because the
 * map's buttons carry an inline opacity.
 */
const DISABLED_CSS = `
:host { all: initial; background: none !important; }
* { cursor: default !important; transition: none !important; animation: none !important; }
button > *, label > *, input, [data-shell-dim] { opacity: 0.45 !important; }
`;

type FirstPaintWindow = Window & { __carmaFirstPaint?: FirstPaint };

export const getFirstPaint = (): FirstPaint | undefined =>
  (window as FirstPaintWindow).__carmaFirstPaint;

/** the route of a hash router url: `#/gesundheit?lat=..` is `/gesundheit` */
export const routeOfHash = (hash = window.location.hash): string =>
  hash.replace(/^#/, "").split("?")[0] || "/";

/**
 * A picture only stands in for exactly the view it was taken of: same url
 * (route, camera and options), same viewport, same pixel density.
 */
export const pictureUrl = (hash = window.location.hash): string =>
  `./last-frame?${new URLSearchParams({
    hash: hash.replace(/^#?\/?/, ""),
    view: [window.innerWidth, window.innerHeight, window.devicePixelRatio].join(
      "x"
    ),
  }).toString()}`;

const isPhone = (width: number) => width < PHONE_MAX_WIDTH;

const readStoredShell = (key: string): StoredShell | null => {
  try {
    const shell = JSON.parse(
      window.localStorage.getItem(key) ?? "null"
    ) as StoredShell | null;
    return shell?.v === SHELL_VERSION &&
      isPhone(shell.width) === isPhone(window.innerWidth)
      ? shell
      : null;
  } catch {
    return null;
  }
};

const mountShell = (
  shell: Pick<StoredShell, "html" | "css" | "hostStyle" | "rootFontSize">
) => {
  if (shell.rootFontSize) {
    const rootStyle = document.createElement("style");
    rootStyle.textContent = `html { font-size: ${shell.rootFontSize}; }`;
    // first in the document: the page's stylesheet wins once it is there
    document.head.prepend(rootStyle);
  }
  const host = document.createElement("div");
  host.id = SHELL_ID;
  host.setAttribute("aria-hidden", "true");
  host.setAttribute("inert", "");
  // closed: neither the app's selectors nor a test may take it for the real
  // controls, and its styles stay inside
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = DISABLED_CSS + shell.css;
  const content = document.createElement("div");
  content.id = "root";
  content.setAttribute("style", shell.hostStyle);
  content.innerHTML = shell.html;
  shadow.append(style, content);
  host.style.cssText =
    "position:fixed;inset:0;z-index:10001;pointer-events:none";
  document.body.append(host);
  window.setTimeout(() => host.remove(), SHELL_MAX_LIFETIME_MS);
  return { host, content };
};

const loadPicture = async (cacheName: string): Promise<HTMLElement | null> => {
  // the Cache API needs a secure context
  if (!("caches" in window)) return null;
  const url = pictureUrl();
  const response = await (await window.caches.open(cacheName)).match(url);
  if (!response) return null;
  const bitmap = await createImageBitmap(await response.blob());
  // the window was resized or the url changed while it was loading
  if (url !== pictureUrl()) return null;
  // a canvas: it holds the decoded picture, an image element would be decoded
  // once more when it is painted, behind everything else the start draws
  const image = document.createElement("canvas");
  image.width = bitmap.width;
  image.height = bitmap.height;
  image.getContext("bitmaprenderer")?.transferFromImageBitmap(bitmap);
  image.style.cssText = "display:block;width:100%;height:100%";
  const container = document.createElement("div");
  container.id = PICTURE_ID;
  container.setAttribute("aria-hidden", "true");
  container.style.cssText =
    "position:fixed;inset:0;z-index:0;pointer-events:none";
  container.append(image);
  document.body.prepend(container);
  performance.mark("carma:last-frame:shown");
  return container;
};

export const showFirstPaint = (options: FirstPaintOptions): void => {
  const route = routeOfHash();
  if (options.skipRoutes?.includes(route)) return;
  const { defaultShell } = options;
  const stored = readStoredShell(`${options.shellKey}:${route}`);
  const shell =
    stored ?? (defaultShell?.routes.includes(route) ? defaultShell : null);
  (window as FirstPaintWindow).__carmaFirstPaint = {
    shell: shell && mountShell(shell),
    picture: loadPicture(options.pictureCache).catch(() => null),
  };
};
