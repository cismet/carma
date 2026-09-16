import {
  faBullseye,
  faCameraRetro,
  faCircle,
  faClock,
  faGlobe,
  faHouseFloodWater,
  faImages,
  faLayerGroup,
  faObjectGroup,
  faPencil,
  faRoute,
  faRuler,
  faSquare,
  faSun,
  faTableColumns,
  faWater,
  faTrain,
} from "@fortawesome/free-solid-svg-icons";

export const iconMap = {
  measurement: faRuler,
  highlight: faObjectGroup,
  drawing: faPencil,
  spotHighlights: faBullseye,
  comparing: faTableColumns,
  timeSeries: faClock,
  flowField: faWater,
  vehicleAnimation: faTrain,
  flood: faHouseFloodWater,
  routing: faRoute,
  "shadow-simulation": faSun,
  oblique: faImages,
  tiltShift: faCameraRetro,
  background: faLayerGroup,
  ortho: faGlobe,
};

export const iconColorMap = {
  bäume: "green",
  gärten: "purple",
  ortho: "black",
  "shadow-simulation": "#d97706",
};
