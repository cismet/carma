/**
 * Keeps a copy of the page's controls (their html and the css rules that apply
 * to it), so that the next start shows them before the app has loaded
 * (`first-paint.ts`), and takes that copy away once the real ones are there.
 */
import {
  SHELL_VERSION,
  getFirstPaint,
  routeOfHash,
  type StoredShell,
} from "./first-paint";

export interface KeepUiShellOptions {
  /** app-scoped localStorage key; the route is appended */
  storageKey: string;
  /** the element holding the controls */
  root: Element;
  /** parts that do not come back after a reload, e.g. an info box */
  exclude?: string[];
  /** parts that are controls without being a button, greyed out as well */
  dim?: string[];
  skipRoutes?: string[];
}

const SETTLE_MS = 1000;
const MIN_INTERVAL_MS = 4000;
const MAX_CHARS = 700_000;
const MAX_INLINE_IMAGE_BYTES = 24_000;

/** never part of the copy: the map itself, and what loads or runs something */
const ALWAYS_EXCLUDED = [
  "canvas",
  "iframe",
  "script",
  "style",
  "link",
  "video",
  "template",
  ".maplibregl-map",
];

const HOST_PROPERTIES = [
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "color",
  "-webkit-font-smoothing",
];

/** commas inside `:where(..)` or `[..]` do not separate selectors */
export const splitSelectors = (selectorText: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selectorText.length; i++) {
    const char = selectorText[i];
    if (char === "\\") i++;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (char === "," && depth === 0) {
      parts.push(selectorText.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(selectorText.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
};

const INTERACTION =
  /(^|[^\\]):(hover|focus|focus-visible|focus-within|active|visited|target)\b/;
const PSEUDO_ELEMENT =
  /::?(before|after|placeholder|marker|selection|-webkit-[\w-]+|-moz-[\w-]+|file-selector-button|backdrop)\b(\([^)]*\))?/g;
const DOCUMENT_ROOT = /^(:root|html|body)$/;

/** the selectors of a rule that apply inside the copy */
const matchingSelectors = (root: Element, selectorText: string): string[] =>
  splitSelectors(selectorText).flatMap((selector) => {
    if (DOCUMENT_ROOT.test(selector)) return [":host"];
    if (INTERACTION.test(selector)) return [];
    const subject = selector.replace(PSEUDO_ELEMENT, "").trim();
    // a bare `::before`, or one behind a combinator, stands for any element
    if (subject === "" || /[\s>+~]$/.test(subject)) return [selector];
    try {
      return root.querySelector(subject) ? [selector] : [];
    } catch {
      return [];
    }
  });

const absoluteUrls = (css: string, base: string) =>
  css.replace(
    /url\((["']?)(?!data:|https?:|blob:|#)([^"')]+)\1\)/g,
    (_match, _quote, path: string) => `url("${new URL(path, base).href}")`
  );

const collectRules = (root: Element, rules: CSSRuleList): string => {
  let css = "";
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule) {
      const selectors = matchingSelectors(root, rule.selectorText);
      if (selectors.length === 0) continue;
      const body = rule.cssText.slice(rule.selectorText.length).trim();
      css += selectors.join(",") + body;
    } else if ("cssRules" in rule && !(rule instanceof CSSKeyframesRule)) {
      const inner = collectRules(root, (rule as CSSGroupingRule).cssRules);
      const prelude = rule.cssText.slice(0, rule.cssText.indexOf("{"));
      if (inner) css += `${prelude}{${inner}}`;
    } else if (rule.cssText.startsWith("@layer")) {
      // the order of the layers, not their content
      css += rule.cssText;
    }
  }
  return css;
};

const collectCss = (root: Element): string => {
  let css = "";
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      css += absoluteUrls(
        collectRules(root, sheet.cssRules),
        sheet.href ?? document.baseURI
      );
    } catch {
      // a sheet of another origin cannot be read
    }
  }
  return css;
};

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** a picture much larger than it is shown, at twice the size it is shown in */
const shrink = async (blob: Blob, width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * 2);
  canvas.height = Math.round(height * 2);
  const bitmap = await createImageBitmap(blob);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/png");
};

const inlineImages = new Map<string, Promise<string | null>>();
/** an image that has to be asked for again would come in after the button */
const inlineImage = (image: HTMLImageElement): Promise<string | null> => {
  const src = image.currentSrc || image.src;
  let pending = inlineImages.get(src);
  if (!pending) {
    const { width, height } = image.getBoundingClientRect();
    // not laid out, on a phone for example: another time perhaps
    if (width === 0 || height === 0) return Promise.resolve(null);
    pending = (async () => {
      if (new URL(src, document.baseURI).origin !== window.location.origin)
        return null;
      const blob = await (await fetch(src, { cache: "force-cache" })).blob();
      if (!blob.type.startsWith("image/")) return null;
      return blob.size > MAX_INLINE_IMAGE_BYTES
        ? shrink(blob, width, height)
        : readAsDataUrl(blob);
    })().catch(() => null);
    inlineImages.set(src, pending);
  }
  return pending;
};

/** the copy as `first-paint.ts` shows it */
export const takeUiShell = async (
  source: Element,
  exclude: string[] = [],
  dim: string[] = []
): Promise<StoredShell> => {
  const wrapper = document.createElement("div");
  wrapper.id = "root";
  // an inert document: cloned images there load nothing
  const inert = document.implementation.createHTMLDocument("");
  for (const child of Array.from(source.children))
    wrapper.append(inert.importNode(child, true));
  // paired with their originals before anything is taken out
  const originals = Array.from(source.querySelectorAll("img"));
  const images = Array.from(wrapper.querySelectorAll("img"), (copy, index) => ({
    copy,
    original: originals[index],
  }));
  for (const selector of [...ALWAYS_EXCLUDED, ...exclude])
    for (const element of Array.from(wrapper.querySelectorAll(selector)))
      element.remove();
  for (const selector of dim)
    for (const element of Array.from(wrapper.querySelectorAll(selector)))
      element.setAttribute("data-shell-dim", "");
  await Promise.all(
    images.map(async ({ copy, original }) => {
      if (!wrapper.contains(copy) || copy.src.startsWith("data:")) return;
      const inline = await inlineImage(original);
      if (inline) copy.setAttribute("src", inline);
    })
  );
  const body = getComputedStyle(document.body);
  return {
    v: SHELL_VERSION,
    width: window.innerWidth,
    html: wrapper.innerHTML,
    css: collectCss(wrapper),
    hostStyle: HOST_PROPERTIES.map(
      (name) => `${name}:${body.getPropertyValue(name)}`
    ).join(";"),
    rootFontSize: getComputedStyle(document.documentElement).fontSize,
  };
};

/** Store the controls now and after every change of them. Returns the undo. */
export const keepUiShell = (options: KeepUiShellOptions): (() => void) => {
  let timer: number | undefined;
  let stopped = false;
  let lastAt = -Infinity;
  let lastRaw = "";

  const save = async () => {
    const route = routeOfHash();
    if (stopped || options.skipRoutes?.includes(route)) return;
    lastAt = performance.now();
    try {
      const shell = await takeUiShell(
        options.root,
        options.exclude,
        options.dim
      );
      const raw = JSON.stringify(shell);
      if (raw === lastRaw || raw.length > MAX_CHARS || route !== routeOfHash())
        return;
      window.localStorage.setItem(`${options.storageKey}:${route}`, raw);
      lastRaw = raw;
      performance.mark("carma:ui-shell:stored");
    } catch {
      // storage full or blocked: the next start shows the default controls
    }
  };
  const schedule = () => {
    window.clearTimeout(timer);
    const wait = Math.max(
      SETTLE_MS,
      lastAt + MIN_INTERVAL_MS - performance.now()
    );
    timer = window.setTimeout(() => {
      if ("requestIdleCallback" in window)
        window.requestIdleCallback(() => void save(), { timeout: 3000 });
      else void save();
    }, wait);
  };

  const observer = new MutationObserver(schedule);
  observer.observe(options.root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  schedule();
  return () => {
    stopped = true;
    observer.disconnect();
    window.clearTimeout(timer);
  };
};

/** how long a control of the copy waits for its real counterpart */
const PENDING_MAX_MS = 4000;
/** how long the rest of a group waits for the last of its controls */
const GROUP_MAX_MS = 1000;
const CONTROL = "[data-test-id]";

/** on the page, laid out, and with its icon loaded */
const isShown = (control: Element) => {
  const { width, height } = control.getBoundingClientRect();
  return (
    width > 0 &&
    height > 0 &&
    Array.from(control.querySelectorAll("img")).every((image) => image.complete)
  );
};

export interface ReleaseUiShellOptions {
  /** take everything away, for a page that shows no controls */
  atOnce?: boolean;
  /**
   * parts that go as a whole once all their controls are there: a row that
   * moves over when one more button comes in would jump otherwise
   */
  groups?: string[];
}

let releasing = false;

/**
 * The real controls are mounted: the copy goes, except for the single controls
 * that are not there yet (a part of the app that loads later, an icon still on
 * its way). Those stay greyed out until the real one is on screen, so nothing
 * disappears and comes back.
 */
export const releaseUiShell = ({
  atOnce = false,
  groups = [],
}: ReleaseUiShellOptions = {}): void => {
  const shell = getFirstPaint()?.shell;
  if (!shell?.host.isConnected) return;
  if (atOnce) {
    shell.host.remove();
    return;
  }
  if (releasing) return;
  releasing = true;
  const { host, content } = shell;
  const deadline = performance.now() + PENDING_MAX_MS;
  const groupDeadline = performance.now() + GROUP_MAX_MS;
  const groupCopies = groups.flatMap((selector) =>
    Array.from(content.querySelectorAll<HTMLElement>(selector))
  );
  const copies = Array.from(content.querySelectorAll<HTMLElement>(CONTROL))
    // a group (the zoom control) is settled by its buttons
    .filter((copy) => !copy.querySelector(CONTROL) && isShown(copy));
  let pending = copies;

  const update = () => {
    const shown = new Set(
      Array.from(document.querySelectorAll(CONTROL))
        .filter(isShown)
        .map((control) => control.getAttribute("data-test-id"))
    );
    pending = pending.filter((copy) => {
      const waits = !shown.has(copy.getAttribute("data-test-id"));
      copy.style.visibility = waits ? "visible" : "";
      return waits;
    });
    for (const group of groupCopies) {
      const waits =
        performance.now() < groupDeadline &&
        pending.some((copy) => group.contains(copy));
      group.style.visibility = waits ? "visible" : "";
    }
    content.style.visibility = "hidden";
    if (pending.length > 0 && performance.now() < deadline) {
      requestAnimationFrame(update);
      return;
    }
    host.remove();
    performance.mark("carma:ui-shell:released");
  };
  // the frame after next: the real controls are painted by then
  requestAnimationFrame(() => requestAnimationFrame(update));
};
