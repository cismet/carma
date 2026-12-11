import { useEffect } from "react";

import { useTiltShiftOverlay } from "../../lib/caged-addons";
import type { AddonComponentProps } from "../../lib/registry";
import { useTiltShiftActions } from "./tilt-shift-actions";
import type { TiltShiftLook } from "./tilt-shift-look";

export type TiltShiftConfig = {
  /**
   * Prefix of the `localStorage` key the look tuned in debug is kept under
   * (`<appKey>::tiltShiftLook`); `tiltShiftControl` may name it instead.
   * Default: "carma".
   */
  appKey?: string;
  /** the route's look; knobs left out take the built-in defaults */
  look?: Partial<TiltShiftLook>;
};

/**
 * Tilt-shift ("miniature") look over the MapLibre map: the bands above and
 * below a sharp strip are blurred, more the further they are from it, which
 * makes a tilted city read like a model. Screen space only; it knows nothing
 * about depth. Meant for the 3D view (`mapViews: ["3d"]`): the host unmounts
 * it on the flat map, which takes the overlay away, and a look left on comes
 * back with the 3D view.
 *
 * The look is on while the addon is mounted, so it is switched like any
 * addon: declared by a route it is on there; undeclared it is available and
 * off, and the addon manager, the button (`tiltShiftControl`) or an API that
 * switches addons turns it on. It offers no control of its own. With
 * `?ff=debug` the layer-bar row and its ribbon, mounted by the host through
 * `useTiltShiftLayerRow`, tune it.
 *
 * The blurred bands themselves are caged (`TiltShiftOverlay`). Without cage
 * the addon draws nothing and does not report itself active, so no debug row
 * appears either.
 */
export const TiltShift = ({ libreMap }: AddonComponentProps<"tiltShift">) => {
  const { look, setActive } = useTiltShiftActions();
  const Overlay = useTiltShiftOverlay();
  const available = Boolean(Overlay);

  // the row only exists while the addon does, see `TiltShiftState.active`
  useEffect(() => {
    if (!available) return;
    setActive(true);
    return () => setActive(false);
  }, [available, setActive]);

  if (!libreMap || !Overlay) {
    return null;
  }

  return <Overlay map={libreMap} look={look} />;
};
