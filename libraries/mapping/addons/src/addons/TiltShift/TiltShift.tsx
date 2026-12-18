import { useEffect } from "react";

import { useCameraRestriction } from "@carma-mapping/engines/maplibre";

import type { AddonComponentProps } from "../../lib/registry";
import { TiltShiftOverlay } from "./TiltShiftOverlay";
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
 * about depth. It draws only while the camera is free, which is the 3D view
 * (a 3D layer on the map): on the flat, north-up map the overlay goes away,
 * and a look left on comes back with the 3D view.
 *
 * The look is on while the addon is mounted, so it is switched like any
 * addon: declared by a route it is on there; undeclared it is available and
 * off, and the addon manager, the button (`tiltShiftControl`) or an API that
 * switches addons turns it on. It offers no control of its own. With
 * `?ff=debug` the layer-bar row and its ribbon, mounted by the host through
 * `useTiltShiftLayerRow`, tune it.
 */
export const TiltShift = ({ libreMap }: AddonComponentProps<"tiltShift">) => {
  const { look, setActive } = useTiltShiftActions();
  const restricted = useCameraRestriction(libreMap)?.restricted ?? true;
  const shown = Boolean(libreMap) && !restricted;

  // the debug row only exists while the look is drawn, see
  // `TiltShiftState.active`
  useEffect(() => {
    if (!shown) return;
    setActive(true);
    return () => setActive(false);
  }, [shown, setActive]);

  if (!libreMap || !shown) {
    return null;
  }

  return <TiltShiftOverlay map={libreMap} look={look} />;
};
