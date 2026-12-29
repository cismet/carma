import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import type { Map as MaplibreMap, Marker } from "maplibre-gl";
import { createPointPins, DEFAULT_PIN_SETTINGS } from "./pointPins";
import type { SolidIcon } from "./pinSolids";

// The drop provides the cyan background. Draw just the search result's white
// glyph, using the same Font Awesome definition as the flat marker.
const dropIcon = ({ icon }: IconDefinition): SolidIcon | null => {
  const [width, height, , , paths] = icon;
  const image = document.createElement("canvas");
  image.width = image.height = 128;
  const context = image.getContext("2d");
  if (!context) return null;
  const scale = (image.width * 0.85) / Math.max(width, height);
  context.translate(image.width / 2, image.height / 2);
  context.scale(scale, scale);
  context.translate(-width / 2, -height / 2);
  context.fillStyle = "#ffffff";
  for (const path of Array.isArray(paths) ? paths : [paths]) {
    context.fill(new Path2D(path));
  }
  return { image, aspect: 1, colour: "#00a9ce", outline: null };
};

export const renderGazetteerDrop = (
  map: MaplibreMap,
  marker: Marker,
  glyph: IconDefinition,
  shadows: boolean
) => {
  const icon = dropIcon(glyph);
  if (!icon) return () => {};
  const { lng, lat } = marker.getLngLat();
  const element = marker.getElement();
  const display = element.style.display;
  const pins = createPointPins(map, {
    id: "carma-gazetteer-drop",
    isCatalogLayer: () => false,
    marker: { lng, lat, icon, cssHeight: 26 },
    onStatus: ({ pins }) => {
      // useMarkerOnSurface owns visibility. Keep its fallback until terrain loads.
      element.style.display = pins ? "none" : display;
    },
  });
  pins.setSettings({ ...DEFAULT_PIN_SETTINGS, form: "drop3d", shadows });
  pins.setActive(true);
  return () => {
    element.style.display = display;
    pins.dispose();
  };
};
