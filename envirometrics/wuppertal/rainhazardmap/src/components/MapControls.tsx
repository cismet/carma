import { useContext } from "react";
import type maplibregl from "maplibre-gl";

import { faComment, faHouseChimney } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import { Tooltip } from "antd";

import { ResponsiveTopicMapContext } from "react-cismap/contexts/ResponsiveTopicMapContextProvider";

import { useEnvirometrics3d } from "@carma-appframeworks/envirometrics";

import { useGazData } from "@carma-appframeworks/portals";
import {
  FullscreenControl,
  LibreMapLocateControl,
  LibrePitchingCompass,
  MapFrameworkSwitcher,
  ZoomControl,
} from "@carma-mapping/components";
import {
  LibFuzzySearch,
  type SearchResultItem,
} from "@carma-mapping/fuzzy-search";
import {
  Control,
  ControlButtonStyler,
} from "@carma-mapping/map-controls-layout";

type MapControlsProps = {
  map: maplibregl.Map | null;
  email: string;
  /** the device can draw the 3D view; without WebGL the 3D button stays away */
  is3dSupported: boolean;
  onHomeClick: () => void;
  onGazetteerSelection: (selection: SearchResultItem | null) => void;
};

/** a mail to the city with the current map link, as the old button wrote it */
const sendTerrainErrorMail = (email: string) => {
  const br = "\n";
  const iOS =
    !!navigator.platform && /iPad|iPhone|iPod/.test(navigator.platform);
  const href = window.location.href.replace(/&/g, "%26").replace(/#/g, "%23");
  const normalMailToHref =
    "mailto:" +
    email +
    "?subject=eventueller Fehler im Geländemodell&body=" +
    encodeURI(
      `Sehr geehrte Damen und Herren,${br}${br} in der Starkregengefahrenkarte `
    ) +
    encodeURI(`auf${br}${br}`) +
    href +
    encodeURI(
      `${br}` +
        `${br}` +
        `ist mir folgendes aufgefallen:${br}` +
        `${br}${br}${br}${br}` +
        `Mit freundlichen Grüßen${br}` +
        `${br}` +
        `${br}`
    );
  const iosMailToHref =
    "mailto:" +
    email +
    "?subject=eventueller Fehler im Geländemodell&body=" +
    encodeURI(
      `Sehr geehrte Damen und Herren, in der Starkregengefahrenkarte `
    ) +
    encodeURI(`auf `) +
    href +
    encodeURI(` ist mir folgendes aufgefallen:`);
  const link = document.createElement("a");
  link.setAttribute("type", "hidden");
  document.body.appendChild(link);
  link.href = iOS ? iosMailToHref : normalMailToHref;
  link.click();
  link.remove();
};

/**
 * Map toolbar: zoom, compass + 2D/3D switch, fullscreen, locate, home, the mail button for errors in
 * the terrain model, and the gazetteer search. Rendered as a child of
 * EnvirometricsMap, whose control layout the controls register in.
 */
export const MapControls = ({
  map,
  email,
  is3dSupported,
  onHomeClick,
  onGazetteerSelection,
}: MapControlsProps) => {
  const view3d = useEnvirometrics3d();
  const is3d = view3d?.is3d ?? false;
  const { responsiveState, gap, windowSize } = useContext<
    typeof ResponsiveTopicMapContext
  >(ResponsiveTopicMapContext);
  const pixelwidth =
    responsiveState === "normal" ? "300px" : windowSize.width - gap;
  const { gazData } = useGazData();

  return (
    <>
      <Control position="topleft" order={10}>
        <ZoomControl mapEngine="maplibre" libreMap={map} />
      </Control>
      {is3dSupported && view3d && (
        <Control position="topleft" order={30}>
          <div className="flex flex-col">
            <Tooltip
              title="mit gedrückter Maustaste drehen und kippen"
              placement="right"
            >
              <ControlButtonStyler
                useDisabledStyle={false}
                className="!border-b-0 !rounded-b-none font-bold !z-[9999999]"
                disabled={!is3d}
                dataTestId="compass-control"
              >
                <LibrePitchingCompass map={is3d ? map : null} />
              </ControlButtonStyler>
            </Tooltip>
            {/* joined to the compass, as in the geoportal (MapWrapper) */}
            <MapFrameworkSwitcher
              className="!rounded-t-none !border-t-[1px]"
              useDisabledStyle={false}
              onToggleOverride={view3d.toggle3d}
              is3d={is3d}
            />
          </div>
        </Control>
      )}
      <Control position="topleft" order={50}>
        <FullscreenControl />
      </Control>
      <Control position="topleft" order={60}>
        <LibreMapLocateControl nativeTooltip={true} />
      </Control>
      <Control position="topleft" order={70}>
        <ControlButtonStyler
          onClick={onHomeClick}
          dataTestId="home-control"
          title="Auf Rathaus positionieren"
        >
          <FontAwesomeIcon icon={faHouseChimney} className="text-lg" />
        </ControlButtonStyler>
      </Control>
      <Control position="topleft" order={80}>
        <ControlButtonStyler
          onClick={() => sendTerrainErrorMail(email)}
          dataTestId="contactButton"
          title="Fehler im Geländemodell melden"
        >
          <FontAwesomeIcon icon={faComment} className="text-lg" />
        </ControlButtonStyler>
      </Control>
      <Control position="bottomleft" order={10}>
        <div className="custom-left-control">
          <LibFuzzySearch
            gazData={gazData}
            pixelwidth={pixelwidth}
            onSelection={onGazetteerSelection}
            placeholder="Stadtteil | Adresse | POI | GEP"
          />
        </div>
      </Control>
    </>
  );
};

export default MapControls;
