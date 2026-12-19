import type { RefCallback } from "react";
import type { Positions } from "./map-control";

/** a part of a control that is drawn on screen, cut to what shows of it */
export type ControlBox = { element: Element; rect: DOMRect };

/**
 * Where the layout's controls are drawn on screen, for things over the map
 * that have to stay clear of them (the buttons on a photo shown over the
 * map, say). A control's element often spans more than it draws: the
 * geoportal's layer bar is a strip across the whole map with a few buttons
 * in it. So the boxes are the parts that draw something: a background, a
 * border, a shadow, text, an image, a button or a form field.
 */
export type ControlBoxes = {
  /** the boxes as they are now */
  get: () => readonly ControlBox[];
  /**
   * Calls `listener` once per frame in which the controls may have moved,
   * come, gone or changed size. Returns the function that stops it.
   */
  subscribe: (listener: () => void) => () => void;
  /** the ref for the element the layout renders a position's controls into */
  containerRef: (position: Positions) => RefCallback<HTMLElement>;
};

type Edges = { left: number; top: number; right: number; bottom: number };

/** elements that draw by what they are, whatever their style */
const DRAWN_TAGS = new Set([
  "BUTTON",
  "CANVAS",
  "IFRAME",
  "IMG",
  "INPUT",
  "SELECT",
  "SVG",
  "TEXTAREA",
  "VIDEO",
]);

const SIDES = ["top", "right", "bottom", "left"] as const;

/** a computed colour that shows nothing: the keyword, or alpha 0 */
const isClear = (color: string): boolean =>
  color === "transparent" ||
  /^rgba\(.*,\s*0(\.0*)?\s*\)$/.test(color) ||
  /\/\s*0(\.0*)?\s*\)$/.test(color);

const draws = (element: Element, style: CSSStyleDeclaration): boolean => {
  if (DRAWN_TAGS.has(element.tagName.toUpperCase())) return true;
  if (
    !isClear(style.backgroundColor) ||
    style.backgroundImage !== "none" ||
    style.boxShadow !== "none"
  ) {
    return true;
  }
  const bordered = SIDES.some(
    (side) =>
      parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
      style.getPropertyValue(`border-${side}-style`) !== "none" &&
      !isClear(style.getPropertyValue(`border-${side}-color`))
  );
  if (bordered) return true;
  return Array.from(element.childNodes).some(
    (node) => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim()
  );
};

const intersect = (rect: Edges, clip: Edges): Edges | null => {
  const left = Math.max(rect.left, clip.left);
  const top = Math.max(rect.top, clip.top);
  const right = Math.min(rect.right, clip.right);
  const bottom = Math.min(rect.bottom, clip.bottom);
  return right > left && bottom > top ? { left, top, right, bottom } : null;
};

/**
 * Walks down from `element` to the parts that draw something, keeping each
 * part's box where it shows: inside `clip`, the screen cut down by every
 * scrolling or clipping element on the way.
 */
const collect = (element: Element, clip: Edges, out: ControlBox[]): void => {
  const style = getComputedStyle(element);
  if (style.display === "none" || parseFloat(style.opacity) === 0) return;
  const rect = element.getBoundingClientRect();
  if (style.visibility !== "hidden" && draws(element, style)) {
    const shown = intersect(rect, clip);
    if (shown) {
      out.push({
        element,
        rect: new DOMRect(
          shown.left,
          shown.top,
          shown.right - shown.left,
          shown.bottom - shown.top
        ),
      });
    }
    return;
  }
  const clips =
    style.display !== "contents" &&
    (style.overflowX !== "visible" || style.overflowY !== "visible");
  const inner = clips ? intersect(rect, clip) : clip;
  if (!inner) return;
  for (const child of Array.from(element.children)) {
    collect(child, inner, out);
  }
};

export const createControlBoxes = (): ControlBoxes => {
  const containers = new Map<Positions, HTMLElement>();
  const refs = new Map<Positions, RefCallback<HTMLElement>>();
  const listeners = new Set<() => void>();
  // null while stale; kept only while someone listens, as only then is it
  // known when it goes stale
  let boxes: readonly ControlBox[] | null = null;
  let frame: number | null = null;
  let watch: {
    sizes: ResizeObserver;
    changes: MutationObserver;
    observed: Set<Element>;
  } | null = null;

  const changed = () => {
    boxes = null;
    if (frame !== null || listeners.size === 0) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      listeners.forEach((listener) => listener());
    });
  };

  const measure = (): readonly ControlBox[] => {
    const screen = {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    };
    const out: ControlBox[] = [];
    for (const container of containers.values()) {
      collect(container, screen, out);
    }
    return out;
  };

  // sizes are watched on the containers and the drawn parts, and only on
  // them; a newly watched element reports its size once, which costs one
  // more measurement and then settles
  const followSizes = (current: readonly ControlBox[]) => {
    if (!watch) return;
    const wanted = new Set<Element>([
      ...containers.values(),
      ...current.map((box) => box.element),
    ]);
    for (const element of watch.observed) {
      if (wanted.has(element)) continue;
      watch.sizes.unobserve(element);
      watch.observed.delete(element);
    }
    for (const element of wanted) {
      if (watch.observed.has(element)) continue;
      watch.sizes.observe(element);
      watch.observed.add(element);
    }
  };

  const observeContainers = () => {
    if (!watch) return;
    watch.changes.disconnect();
    for (const container of containers.values()) {
      watch.changes.observe(container, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style", "hidden"],
      });
    }
  };

  const start = () => {
    watch = {
      sizes: new ResizeObserver(changed),
      changes: new MutationObserver(changed),
      observed: new Set(),
    };
    observeContainers();
    // a scrolling control (the layer bar) moves its parts without resizing
    document.addEventListener("scroll", changed, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", changed);
    boxes = null;
  };

  const stop = () => {
    if (!watch) return;
    watch.sizes.disconnect();
    watch.changes.disconnect();
    watch = null;
    document.removeEventListener("scroll", changed, { capture: true });
    window.removeEventListener("resize", changed);
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    boxes = null;
  };

  return {
    get: () => {
      if (boxes && watch) return boxes;
      const current = measure();
      followSizes(current);
      if (watch) boxes = current;
      return current;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      if (!watch) start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
    containerRef: (position) => {
      let ref = refs.get(position);
      if (!ref) {
        ref = (element) => {
          if (element) containers.set(position, element);
          else containers.delete(position);
          observeContainers();
          changed();
        };
        refs.set(position, ref);
      }
      return ref;
    },
  };
};
