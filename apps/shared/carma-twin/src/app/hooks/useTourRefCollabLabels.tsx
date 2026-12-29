import { useMemo } from "react";

import {
  useOverlayHelper,
  type OptionsOverlayHelper,
} from "@carma-commons/ui/helper-overlay";
import { useHomeViewOverride } from "@carma-mapping/engines-interop/view-state";

import { helpElement } from "../helper/help-element";
import { twin } from "../twin";

const { HomeLabel, HomeText } = twin.texts;

/** overlay label for a moved home button that brought no wording of its own */
const DEFAULT_HOME_OVERRIDE_LABEL = "Zur Startposition";

export const useTourRefCollabLabels = () => {
  const zoom = useOverlayHelper(helpElement("ZOOM"));
  const fullScreen = useOverlayHelper(helpElement("VOLLBILD"));
  const navigator = useOverlayHelper(helpElement("MEINE_POSITION"));
  // the instance's element is written for its own home ("Zum Rathaus Barmen"),
  // so a route that moved the home button feeds its own wording into the
  // collab components' props. The long secondary text stays only when the
  // override brings a destination phrase for it, otherwise it would still
  // talk about that place.
  const homeOverride = useHomeViewOverride();
  const homeConfig = useMemo((): OptionsOverlayHelper | undefined => {
    const collabConfig = helpElement("RATHAUS");
    if (!homeOverride || !collabConfig) {
      return collabConfig;
    }
    const label =
      homeOverride.overlayLabel ??
      homeOverride.tooltip ??
      DEFAULT_HOME_OVERRIDE_LABEL;
    const destination = homeOverride.overlayDestination;
    return {
      primary: {
        ...collabConfig.primary,
        content: <HomeLabel label={label} />,
        contentKey: destination ? `${label}|${destination}` : label,
        // the collab width is measured for the collab wording; the label box
        // is positioned inside the button-sized highlight, so an auto width
        // would wrap at the button's edge
        contentWidth: "max-content",
      },
      ...(destination && collabConfig.secondary
        ? {
            secondary: {
              ...collabConfig.secondary,
              content: <HomeText destination={destination} />,
            },
          }
        : {}),
    };
  }, [homeOverride]);
  const home = useOverlayHelper(homeConfig);
  const measurement = useOverlayHelper(helpElement("MESSUNGEN"));
  const gazetteer = useOverlayHelper(helpElement("GAZETTEER_SUCHE"));
  const toggle2d3d = useOverlayHelper(helpElement("2D_3D_TOGGLE"));
  const alignNorth = useOverlayHelper(helpElement("EINNORDEN"));
  const featureInfo = useOverlayHelper(helpElement("SACHDATENABFRAGE"));

  return useMemo(
    () => ({
      zoom,
      fullScreen,
      navigator,
      home,
      measurement,
      gazetteer,
      toggle2d3d,
      alignNorth,
      featureInfo,
    }),
    [
      zoom,
      fullScreen,
      navigator,
      home,
      measurement,
      gazetteer,
      toggle2d3d,
      alignNorth,
      featureInfo,
    ]
  );
};
