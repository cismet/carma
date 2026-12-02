import { useContext } from "react";

import { Tooltip } from "antd";

import { faHouseChimney } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import { ResponsiveTopicMapContext } from "react-cismap/contexts/ResponsiveTopicMapContextProvider";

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

import { useEnvirometrics3d } from "@carma-appframeworks/envirometrics";

type MapControlsProps = {
  is3dSupported: boolean;
  onHomeClick: () => void;
  onGazetteerSelection: (selection: SearchResultItem | null) => void;
};

/**
 * Map toolbar: zoom, compass + 2D/3D switch, fullscreen, locate, home,
 * gazetteer search. Rendered as a child of EnvirometricsMap, whose control
 * layout the controls register in.
 */
export const MapControls = ({
  is3dSupported,
  onHomeClick,
  onGazetteerSelection,
}: MapControlsProps) => {
  const { responsiveState, gap, windowSize } = useContext<
    typeof ResponsiveTopicMapContext
  >(ResponsiveTopicMapContext);
  const pixelwidth =
    responsiveState === "normal" ? "300px" : windowSize.width - gap - 2;

  const { gazData } = useGazData();
  const view3d = useEnvirometrics3d();
  const is3d = view3d?.is3d ?? false;
  const libreMap = view3d?.map ?? null;

  return (
    <>
      <Control position="topleft" order={10}>
        <ZoomControl mapEngine="maplibre" libreMap={libreMap} />
      </Control>
      {is3dSupported && (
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
                <LibrePitchingCompass map={is3d ? libreMap : null} />
              </ControlButtonStyler>
            </Tooltip>
            {/* joined to the compass, as in the geoportal (MapWrapper) */}
            <MapFrameworkSwitcher
              className="!rounded-t-none !border-t-[1px]"
              useDisabledStyle={false}
              onToggleOverride={view3d?.toggle3d}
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
          title={"Zur Startposition:\nÜberflutungsbereich Unterdörnen, Barmen"}
        >
          <FontAwesomeIcon icon={faHouseChimney} className="text-lg" />
        </ControlButtonStyler>
      </Control>
      <Control position="bottomleft" order={10}>
        <div className="pl-1">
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
