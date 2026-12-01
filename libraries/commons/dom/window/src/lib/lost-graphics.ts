/**
 * A browser takes the WebGL context away from a page when the GPU runs short
 * of memory, the driver resets, or the page is blocked after earlier losses.
 * MapLibre then stops drawing, and the next layer whose three.js renderer is
 * built on that context throws (`getContextAttributes()` is null on a lost
 * context), which drops the app into its error page with a stack trace that
 * says nothing useful to the person in front of it.
 *
 * `watchLostGraphics` remembers every canvas whose context was lost and not
 * restored, so the error page can tell this case apart and offer a reload.
 * A reload gets a fresh context; when the browser keeps refusing one, only
 * freeing GPU memory (other tabs) or restarting the browser helps.
 */
const lostCanvases = new Set<HTMLCanvasElement>();

/**
 * What three.js and browsers say when a renderer is built on a lost or
 * refused context: Safari's message names the call, three's own error covers
 * a context that could not be created at all.
 */
const LOST_GRAPHICS_MESSAGES = [
  "getContextAttributes",
  "Error creating WebGL context",
];

let lostGraphicsWatched = false;

export const watchLostGraphics = (): void => {
  if (lostGraphicsWatched || typeof window === "undefined") {
    return;
  }
  lostGraphicsWatched = true;

  // context events do not bubble, but the capture phase still passes window
  window.addEventListener(
    "webglcontextlost",
    (event) => {
      if (event.target instanceof HTMLCanvasElement) {
        lostCanvases.add(event.target);
      }
    },
    true
  );
  window.addEventListener(
    "webglcontextrestored",
    (event) => {
      if (event.target instanceof HTMLCanvasElement) {
        lostCanvases.delete(event.target);
      }
    },
    true
  );
};

/**
 * Whether a canvas still on the page has lost its graphics context. A removed
 * map loses its context on purpose (`map.remove()`), so canvases that left the
 * document do not count and are forgotten here.
 */
export const hasLostGraphics = (): boolean => {
  let lost = false;
  for (const canvas of lostCanvases) {
    if (canvas.isConnected) {
      lost = true;
    } else {
      lostCanvases.delete(canvas);
    }
  }
  return lost;
};

/**
 * Whether an error that reached the error page comes from lost graphics:
 * either a canvas on the page is without its context, or the message is one
 * a renderer gives on a lost context. Ask while the failed tree is still
 * mounted (the fallback's first render), before the map removes its canvas.
 */
export const isLostGraphicsError = (error: unknown): boolean => {
  if (hasLostGraphics()) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return LOST_GRAPHICS_MESSAGES.some((part) => message.includes(part));
};
