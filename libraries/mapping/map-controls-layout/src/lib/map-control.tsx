import { ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import ControlRenderer from "./components/ControlRenderer";
import { createControlBoxes } from "./control-boxes";
import { ControlContext } from "./control-context";
import { createControlRegistry } from "./control-registry";

export type Positions =
  | "topleft"
  | "topright"
  | "topcenter"
  | "bottomleft"
  | "bottomright"
  | "bottomcenter";

interface ControlLayoutProps {
  children: ReactNode;
  ifStorybook?: boolean;
  onResponsiveCollapse?: (collapseEvent: any) => void;
  onHeightResize?: (height: number) => void;
  debugMode?: boolean;
  /**
   * Takes every control off the screen except those marked `keepVisible`, e.g.
   * while something else has the map to itself. Hidden, not unmounted: their
   * content keeps its state (a search with a mode open, a panel with its
   * inputs) until this is switched off again.
   */
  hideControls?: boolean;
}

function ControlLayout({ children, hideControls = false }: ControlLayoutProps) {
  // Controls register into the registry instead of layout state, so a
  // control's content change never re-renders the layout or its consumers.
  const [registry] = useState(createControlRegistry);
  const [boxes] = useState(createControlBoxes);
  const [hasCanvas, setHasCanvas] = useState(false);

  useEffect(() => {
    registry.setHideControls(hideControls);
  }, [registry, hideControls]);

  const addCanvas = useCallback(() => {
    setHasCanvas(true);
  }, []);

  const removeCanvas = useCallback(() => {
    setHasCanvas(false);
  }, []);

  const contextValue = useMemo(
    () => ({ registry, boxes, addCanvas, removeCanvas }),
    [registry, boxes, addCanvas, removeCanvas]
  );

  return (
    <ControlContext.Provider value={contextValue}>
      {children}
      {/* Render ControlRenderer directly when there's no canvas */}
      {!hasCanvas && <ControlRenderer registry={registry} boxes={boxes} />}
    </ControlContext.Provider>
  );
}

export default ControlLayout;
