import type { CismapLayerProps } from "../contracts/cismap-layer-props.d";
import type {
  BackgroundLayer,
  Layer,
  LayerStackEntry,
  SavedLayerConfig,
} from "@carma-mapping/layers";
import type { Availability } from "@carma-commons/utils";
import { SELECTED_LAYER_INDEX, SelectionItem } from "../..";

// TODO elevate some of the type here to carma-commons

export type GeoportalCollection = {
  title: string;
  description: string;
  type: "collection";
  layers: LayerStackEntry[];
  backgroundLayer: BackgroundLayer;
  thumbnail: any;
  id: string;
  serviceName: string;
};

export type LayerInfo = {
  title: string;
  layers: string;
  /** short attribution line */
  description?: string;
  /** info panel html: what the map shows */
  inhalt?: string;
  /** info panel html: what the map is good for */
  eignung?: string;
  layerType?: BackgroundLayer["layerType"];
  /** where this base map is offered; omitted means everywhere */
  availability?: Availability;
};

export type LayerMap = {
  [key: string]: LayerInfo;
};

// NamedStyles

type CSSFilter = string;

interface StyleProperties {
  opacity: number;
  "css-filter"?: CSSFilter;
}

export type NamedStyles = {
  [key: string]: StyleProperties;
};

interface VectorLayerOptions {
  type: "vector";
  style: any;
}

interface WMSOptions {
  type: "wms" | "wms-nt";
  url: string;
  layers: string;
  tiled?: boolean;
  transparent?: boolean;
  maxNativeZoom?: number;
  version?: string;
  /** credit (HTML) shown with the map */
  attribution?: string;
  /** not drawn below this zoom of the map */
  minZoom?: number;
}

interface WMTSOptions {
  type: "wmts" | "wmts-nt";
  url: string;
  layers: string;
  version?: string;
  tiled?: boolean;
  transparent: boolean;
  maxNativeZoom?: number;
  buffer?: number;
  /** credit (HTML) shown with the map */
  attribution?: string;
  /** not drawn below this zoom of the map */
  minZoom?: number;
}

interface TilesOptions {
  type: "tiles";
  url: string;
  maxNativeZoom?: number;
  maxZoom?: number;
  /** credit (HTML) shown with the map */
  attribution?: string;
  /** not drawn below this zoom of the map */
  minZoom?: number;
}

export type NamedLayers = {
  [key: string]: TilesOptions | VectorLayerOptions | WMSOptions | WMTSOptions;
};

interface CismetDefaults {
  wms: Omit<CismapLayerProps, "type">;
  vector: {};
}

export interface LayerConfig {
  namedStyles?: NamedStyles;
  defaults?: CismetDefaults;
  namedLayers: NamedLayers;
}

export interface DefaultLayerConfig {
  namedStyles: NamedStyles;
  defaults: CismetDefaults;
  namedLayers?: NamedLayers;
}

export type Settings = {
  showLayerButtons: boolean;
  showFullscreen: boolean;
  showLocator: boolean;
  showMeasurement: boolean;
  add3dMode?: boolean;
};

// Store Mapping Slice

export interface LayerState {
  layers: LayerStackEntry[];
  selectedLayerIndex: SELECTED_LAYER_INDEX | number;
  /** the base map chosen inside each background category, by category id */
  selectedByCategory: Record<string, BackgroundLayer>;
  /** the active category's base map, its `id` being the category id */
  backgroundLayer: BackgroundLayer;
}

export interface BackgroundLayerCatalogEntry {
  id: string;
  title: string;
  group: string;
  style: string;
  config: BackgroundLayer;
}

export interface MappingState extends LayerState {
  savedLayerConfigs: SavedLayerConfig[];
  paleOpacityValue: number;
  showLeftScrollButton: boolean;
  showRightScrollButton: boolean;
  activeInteractionLayerID: string | null;
  activeInteractionButtonID: string | null;
  showFullscreenButton: boolean;
  showLocatorButton: boolean;
  showMeasurementButton: boolean;
  showHamburgerMenu: boolean;
  focusMode: boolean;
  startDrawing: boolean;
  clickFromInfoView: boolean;
  maplibreMaps?: any;
  configSelection?: SelectionItem;
  layersIdle: boolean;
  backgroundLayers?: BackgroundLayerCatalogEntry[];
}

export interface FeatureInfoState {
  features: any[];
  selectedFeature: any;
  secondaryInfoBoxElements: any[];
  infoText: string;
  preferredLayerId: string;
  preferredVectorLayerId?: number;
  vectorInfo: any;
  vectorInfos: FeatureInfo[];
  nothingFoundIDs: string[];
  loading: boolean;
  completedVectorLayers: string[];
  triggerSelectionById: string | null;
}

export interface SelectedObject {
  geometry?: Geometry;
  id: string;
  properties: {
    restored: boolean;
    collectionId: string;
    layerId: string;
    additionalInfo?: string;
    subtitle?: string;
    title: string;
  };
}
