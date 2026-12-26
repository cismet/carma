import { useCallback, useState } from "react";
import type maplibregl from "maplibre-gl";

import GenericModalApplicationMenu from "react-cismap/topicmaps/menu/ModalApplicationMenu";

import {
  EnvirometricsMap,
  FeatureInfoGauge3d,
  getNotesLayer,
  getWuppertal3dLayers,
  useEnvirometrics3d,
  useNotesInteraction,
  WUPPERTAL_3D_BACKGROUND_COLOR,
  WUPPERTAL_3D_HOME_PITCH,
  WUPPERTAL_TILESET_COLOR_CORRECTIONS,
  type EnvirometricsControlState,
  type EnvirometricsMapProps,
} from "@carma-appframeworks/envirometrics";
import { getCollabedHelpComponentConfig } from "@carma-collab/wuppertal/starkregengefahrenkarte";
import {
  getApplicationVersion,
  TAILWIND_CLASSNAMES_FULLSCREEN_FIXED,
} from "@carma-commons/utils";
import {
  LibreMapSelectionContent,
  useSelectionLibreMap,
  type LibreLayer,
} from "@carma-mapping/engines/maplibre";
import { useSelection, type SelectionMetaData } from "@carma-appframeworks/portals";
import { ENDPOINT, isAreaTypeWithGEP } from "@carma-commons/resources";
import { resolveFeatureFlags } from "@carma-providers/feature-flag";
import { type SearchResultItem } from "@carma-mapping/fuzzy-search";

import { MapControls } from "./components/MapControls";
import config from "./config";
import { useHinweisNotes } from "./hooks/useHinweisNotes";
import versionData from "./version.json";
import "./notification.css";

const EMAIL = "starkregen@stadt.wuppertal.de";

/** Leaflet zoom (256 px tiles), as the old map took it */
export const HOME_ZOOM = 18;
/** [lat, lng] */
export const HOME_CENTER: [number, number] = [
  51.272021202386675, 7.201605141162873,
];

const NOTES_LAYER_ID = "rainhazardmap-notes";
/** the notes showed from Leaflet zoom 18 on, MapLibre zoom 17 */
const NOTES_MIN_ZOOM = 17;
const NOTES_COLOR = "#525C55";

/** the info box's third background, "Luftbild", becomes the mesh in 3D */
const AERIAL_BACKGROUND_INDEX = 2;
/** the home view in 3D, MapLibre zoom (the url's zoom minus 1) */
const HOME_ZOOM_3D = 17;

/** the 3D background of the chosen info box background, as in geoportal 1.5 */
const libre3dLayers = (state: EnvirometricsControlState) =>
  getWuppertal3dLayers(state.selectedBackground, AERIAL_BACKGROUND_INDEX);

/**
 * On the mesh the particles drown in the aerial texture; there the moving
 * runoff water takes their place (max values, animation on).
 */
const RUNOFF_WATER_3D: EnvirometricsMapProps["runoffWater3d"] = {
  when: (state) => state.selectedBackground === AERIAL_BACKGROUND_INDEX,
  // `#/...?ff=debug`: the panel with the water's knobs. Read once at load,
  // the app's own url sync may drop the parameter afterwards.
  debug: resolveFeatureFlags({ debug: { default: false, alias: "debug" } })[
    "debug"
  ],
};

const LIBRE_MAP_PROPS: EnvirometricsMapProps["libreMapProps"] = {
  backgroundColor: WUPPERTAL_3D_BACKGROUND_COLOR,
};

function App({ is3dSupported }: { is3dSupported: boolean }) {
  const version = getApplicationVersion(versionData);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const is3d = useEnvirometrics3d()?.is3d ?? false;

  const notes = useHinweisNotes(config.config.hinweisDataUrl as string);
  useNotesInteraction(map, notes, { minZoom: NOTES_MIN_ZOOM });
  const additionalLibreLayers = useCallback(
    (_state: EnvirometricsControlState): LibreLayer[] =>
      notes.length > 0
        ? [
            getNotesLayer(NOTES_LAYER_ID, notes, {
              minZoom: NOTES_MIN_ZOOM,
              color: NOTES_COLOR,
            }),
          ]
        : [],
    [notes]
  );

  const { setSelection } = useSelection();
  const onGazetteerSelection = useCallback(
    (selection: SearchResultItem | null) => {
      if (!selection) {
        setSelection(null);
        return;
      }
      const selectionMetaData: SelectionMetaData = {
        selectedFrom: "gazetteer",
        selectionTimestamp: Date.now(),
        isAreaSelection: isAreaTypeWithGEP(selection.type as ENDPOINT),
      };
      setSelection(Object.assign({}, selection, selectionMetaData));
    },
    [setSelection]
  );
  useSelectionLibreMap({ map });

  const onHomeClick = useCallback(() => {
    map?.flyTo({
      center: [HOME_CENTER[1], HOME_CENTER[0]],
      // MapLibre counts zoom in 512 px tiles, Leaflet in 256 px tiles
      zoom: is3d ? HOME_ZOOM_3D : HOME_ZOOM - 1,
      pitch: is3d ? WUPPERTAL_3D_HOME_PITCH : 0,
      bearing: 0,
    });
  }, [map, is3d]);

  return (
    <div className={TAILWIND_CLASSNAMES_FULLSCREEN_FIXED}>
      <EnvirometricsMap
        applicationMenuTooltipString="Anleitung | Hintergrund"
        appMenu={
          <GenericModalApplicationMenu
            {...getCollabedHelpComponentConfig({
              versionString: version,
              reactCismapRHMVersion: "_",
              email: EMAIL,
            })}
          />
        }
        contactButtonEnabled={false}
        locatorControl={false}
        fullScreenControl={false}
        zoomControls={false}
        // the app's own gazetteer, in MapControls
        gazetteerSearchControl={false}
        emailaddress={EMAIL}
        initialState={config.initialState}
        config={config.config}
        homeZoom={HOME_ZOOM}
        homeCenter={[51.27202324060668, 7.20162372978018]}
        modeSwitcherTitle="Starkregengefahrenkarte"
        documentTitle="Starkregengefahrenkarte Wuppertal"
        additionalLibreLayers={additionalLibreLayers}
        libre3dLayers={libre3dLayers}
        tilesetColorCorrections={WUPPERTAL_TILESET_COLOR_CORRECTIONS}
        libreMapProps={LIBRE_MAP_PROPS}
        // no water surface for heavy rain: the depths, velocities and
        // particles lie on the terrain in 3D as well
        modelLayersIn3d
        runoffWater3d={RUNOFF_WATER_3D}
        setLibreMap={setMap}
      >
        <MapControls
          map={map}
          email={EMAIL}
          is3dSupported={is3dSupported}
          onHomeClick={onHomeClick}
          onGazetteerSelection={onGazetteerSelection}
        />
        <LibreMapSelectionContent map={map} />
        <FeatureInfoGauge3d />
      </EnvirometricsMap>
    </div>
  );
}

export default App;
