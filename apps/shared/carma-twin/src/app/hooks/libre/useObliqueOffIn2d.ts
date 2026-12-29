import { useEffect, useRef } from "react";

import { useObliqueViewerActions } from "@carma-mapping/addons";
import { HASH_LAUNCH_MODE } from "@carma-commons/utils";

import { geoportalInitialHashState } from "../../store";

/**
 * The Schrägluftbild viewer is a 3D mode: its addon entry is limited to the
 * 3D view, so going back to 2D unmounts it. This turns it off as well, so
 * its row leaves the layer bar and it does not come back by itself with the
 * next 3D view.
 *
 * A page that opens in 2D turns it off too: the stored state is shared by
 * every window, and a viewer left on in another window would otherwise put
 * a dead row into this one's layer bar. A 3D link also starts in 2D until
 * its launch effect has switched the view, so the decision is taken from
 * the link the app started with, not from the view on screen.
 */
export const useObliqueOffIn2d = ({
  enabled,
  libre3d,
}: {
  enabled: boolean;
  libre3d: boolean;
}) => {
  const { isOn, setOn } = useObliqueViewerActions();
  const was3dRef = useRef(libre3d);
  const startHandledRef = useRef(false);

  useEffect(() => {
    if (!enabled || startHandledRef.current) return;
    startHandledRef.current = true;
    const startsIn3d =
      geoportalInitialHashState.launchMode === HASH_LAUNCH_MODE.THREE_D;
    if (!startsIn3d && isOn) setOn(false);
  }, [enabled, isOn, setOn]);

  useEffect(() => {
    const leftThreeD = was3dRef.current && !libre3d;
    was3dRef.current = libre3d;
    if (enabled && leftThreeD && isOn) setOn(false);
  }, [enabled, libre3d, isOn, setOn]);
};
