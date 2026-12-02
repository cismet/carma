import { useCallback, useState } from "react";

import { version as cismapEnvirometricsVersion } from "@cismet-dev/react-cismap-envirometrics-maps/meta";
import GenericModalApplicationMenu from "react-cismap/topicmaps/menu/ModalApplicationMenu";

import {
  EnvirometricsMap,
  useEnvirometrics3d,
  type EnvirometricsControlState,
  type EnvirometricsMapProps,
} from "@carma-appframeworks/envirometrics";
import { getCollabedHelpComponentConfig } from "@carma-collab/wuppertal/hochwassergefahrenkarte";
import { getApplicationVersion } from "@carma-commons/utils";
import {
  LibreMapSelectionContent,
  type LibreLayer,
} from "@carma-mapping/engines/maplibre";

import { MapControls } from "./components/MapControls";
import { NOTES_LAYER } from "./components/notes-layer";
import { StateAwareChildren } from "./components/StateAwareChildren";
import config from "./config";
import { EMAIL } from "./config/app.config";
import {
  LIBRE_HOME_PITCH,
  LIBRE_HOME_ZOOM,
  LIBRE_MAP_BACKGROUND_COLOR,
  TILESET_COLOR_CORRECTIONS,
  getLibre3dLayers,
} from "./config/libre.config";
import { DEFAULT_HOME_VIEW_REF } from "./config/view.config";
import { useFloodingmapInitialValues } from "./hooks/useFloodingmapInitialValues";
import { useFloodingSelection } from "./hooks/useFloodingSelection";
import versionData from "./version.json";

const enableControlStateToggle = (controlState: EnvirometricsControlState) =>
  controlState.selectedSimulation !== 2;

const onToggleState = (
  toggleState: boolean | undefined,
  state: EnvirometricsControlState
) => state.selectedSimulation !== 2 && toggleState;

/**
 * Without HW-Schutz the scenario's hazard layer, with it the notes on the
 * protection structures. In 3D both lie on the ground, as in 2D.
 */
const getAdditionalLibreLayers = (
  state: EnvirometricsControlState
): LibreLayer[] => {
  const simulation = config.config.simulations[state.selectedSimulation];
  if (!state.customInfoBoxToggleState) {
    const layers = simulation?.gefaehrdungsLayer as string | undefined;
    return layers
      ? [
          {
            type: "wms",
            url: config.config.modelWMS,
            layers,
            styles: simulation.depthStyle as string | undefined,
            version: "1.1.1",
            format: "image/png",
            transparent: true,
            opacity: 0.8,
            carmaLayerId: "floodingmap-gefaehrdung",
          },
        ]
      : [];
  }
  return state.selectedSimulation !== 2 ? [NOTES_LAYER] : [];
};

/** the 3D background of the chosen info box background, as in geoportal 1.5 */
const libre3dLayers = (state: EnvirometricsControlState) =>
  getLibre3dLayers(state.selectedBackground);

const LIBRE_MAP_PROPS: EnvirometricsMapProps["libreMapProps"] = {
  backgroundColor: LIBRE_MAP_BACKGROUND_COLOR,
};

function FloodingmapAppContent({ is3dSupported }: { is3dSupported: boolean }) {
  const version = getApplicationVersion(versionData);
  const [hochwasserschutz, setHochwasserschutz] = useState(true);

  const { homeCenter, homeLeafletZoom, initialEnviroMetricState } =
    useFloodingmapInitialValues();

  const view3d = useEnvirometrics3d();
  const is3d = view3d?.is3d ?? false;
  const map = view3d?.map ?? null;
  const { onGazetteerSelection } = useFloodingSelection(map);

  const onHomeClick = useCallback(() => {
    if (!map) return;
    map.flyTo({
      center: [DEFAULT_HOME_VIEW_REF.lng, DEFAULT_HOME_VIEW_REF.lat],
      // MapLibre counts zoom in 512 px tiles, Leaflet in 256 px tiles
      zoom: is3d ? LIBRE_HOME_ZOOM : homeLeafletZoom - 1,
      pitch: is3d ? LIBRE_HOME_PITCH : 0,
      bearing: 0,
    });
  }, [map, is3d, homeLeafletZoom]);

  const appMenu = (
    <GenericModalApplicationMenu
      {...getCollabedHelpComponentConfig({
        version,
        versionString: version,
        reactCismapRHMVersion: cismapEnvirometricsVersion,
        email: EMAIL,
      })}
    />
  );

  return (
    <div className="fixed w-full h-full">
      <div
        className={
          !is3d
            ? "envirometricmap-container isMode2d"
            : "envirometricmap-container isMode3d"
        }
      >
        <EnvirometricsMap
          appMenu={appMenu}
          applicationMenuTooltipString="Anleitung | Hintergrund"
          initialState={initialEnviroMetricState}
          config={config.config}
          homeZoom={homeLeafletZoom}
          homeCenter={homeCenter}
          modeSwitcherTitle="Hochwassergefahrenkarte Wuppertal"
          documentTitle="Hochwassergefahrenkarte Wuppertal"
          locatorControl={false}
          fullScreenControl={false}
          zoomControls={false}
          // the app's own gazetteer, in MapControls
          gazetteerSearchControl={false}
          customInfoBoxToggleState={hochwasserschutz}
          customInfoBoxToggleStateSetter={setHochwasserschutz}
          customInfoBoxDerivedToggleState={onToggleState}
          customInfoBoxDerivedToggleClickable={enableControlStateToggle}
          additionalLibreLayers={getAdditionalLibreLayers}
          libre3dLayers={libre3dLayers}
          tilesetColorCorrections={TILESET_COLOR_CORRECTIONS}
          libreMapProps={LIBRE_MAP_PROPS}
        >
          <MapControls
            is3dSupported={is3dSupported}
            onHomeClick={onHomeClick}
            onGazetteerSelection={onGazetteerSelection}
          />
          <StateAwareChildren />
          <LibreMapSelectionContent map={map} />
        </EnvirometricsMap>
      </div>
    </div>
  );
}

function App({ is3dSupported }: { sync?: boolean; is3dSupported: boolean }) {
  return <FloodingmapAppContent is3dSupported={is3dSupported} />;
}

export default App;
