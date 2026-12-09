/**
 * A browser that gives the page no WebGL context at all: hardware
 * acceleration is off, the graphics card or its driver is blocked, a virtual
 * machine or remote session has no graphics card, or the browser turned WebGL
 * off after its GPU process crashed several times. MapLibre then throws while
 * building the map, with "Failed to initialize WebGL" on its own or inside a
 * JSON string of the `webglcontextcreationerror` event.
 *
 * Unlike lost graphics (see `lost-graphics.ts`) the map never had a context,
 * so freeing graphics memory does not help; the browser's settings do.
 */
const WEBGL_UNAVAILABLE_MESSAGES = [
  "Failed to initialize WebGL",
  "webglcontextcreationerror",
];

/** whether an error says the browser could not create a WebGL context */
export const isWebGLUnavailableError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return WEBGL_UNAVAILABLE_MESSAGES.some((part) => message.includes(part));
};
