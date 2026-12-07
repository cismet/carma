import { useEffect, useRef } from "react";

import { useObliqueViewerActions } from "@carma-mapping/addons";

/**
 * The Schrägluftbild viewer is a 3D mode: its addon entry is limited to the
 * 3D view, so going back to 2D unmounts it. This turns it off as well, so
 * its row leaves the layer bar and it does not come back by itself with the
 * next 3D view. Only the step from 3D to 2D counts; a page that starts in 2D
 * before a 3D link has been applied keeps the viewer's stored state.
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

  useEffect(() => {
    const leftThreeD = was3dRef.current && !libre3d;
    was3dRef.current = libre3d;
    if (enabled && leftThreeD && isOn) setOn(false);
  }, [enabled, libre3d, isOn, setOn]);
};
