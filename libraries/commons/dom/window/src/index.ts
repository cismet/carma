// collate into a shallow version of window namespace
import { carmaWindowLocation as location } from "./lib/location";
import { getWindowDimensions as getDimensions } from "./lib/getWindowDimensions";
export const carmaWindow = {
  location,
  getDimensions,
};

// as individual exports
export { getWindowDimensions } from "./lib/getWindowDimensions";
export {
  handleDelayedRender,
  type DelayedRenderOptions,
} from "./lib/handleDelayedRender";

export { cjsGlobalShim } from "./lib/cjsGlobalShim";

export { waitForAnimationFrames } from "./lib/waitForAnimationFrames";

export { preventPinchZoom } from "./lib/prevent-pinch-zoom";

export { rescueJitteryTaps } from "./lib/rescue-jittery-taps";

export {
  isStaleChunkError,
  reloadOnStaleChunk,
  type ReloadOnStaleChunkOptions,
} from "./lib/reload-on-stale-chunk";

export {
  hasLostGraphics,
  isLostGraphicsError,
  watchLostGraphics,
} from "./lib/lost-graphics";

export { isWebGLUnavailableError } from "./lib/webgl-unavailable";

export { WindowEventNames, type WindowEventName } from "./lib/events";
