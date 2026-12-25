import { useMemo } from "react";
import { CarmaMap, type LibreLayer } from "@carma-mapping/core";

import "bootstrap/dist/css/bootstrap.min.css";
import "react-bootstrap-typeahead/css/Typeahead.css";
import "leaflet/dist/leaflet.css";
import "react-cismap/topicMaps.css";

import type { NamedStyle } from "./types";

interface StyleViewerProps {
  styles: NamedStyle[];
}

/**
 * Shows vector styles on the CarmaMap, with its info box, address search and
 * map position in the address. The info box content comes from the
 * infoBoxMapping in the style's own metadata.
 */
export default function StyleViewer({ styles }: StyleViewerProps) {
  const libreLayers = useMemo(
    () =>
      styles.map(
        ({ name, style }) => ({ type: "vector", name, style } as LibreLayer)
      ),
    [styles]
  );

  return (
    <CarmaMap
      appKey="vector-playground"
      mapEngine="maplibre"
      exposeMapToWindow
      modalMenuControl={false}
      gazetteerInfoOnClick={false}
      libreLayers={libreLayers}
    />
  );
}
