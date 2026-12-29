import type { Map as MaplibreMap } from "maplibre-gl";

import { SelectionMetaData, useSelection } from "@carma-appframeworks/portals";
import { ENDPOINT, isAreaTypeWithGEP } from "@carma-commons/resources";
import { useSelectionLibreMap } from "@carma-mapping/engines/maplibre";
import { type SearchResultItem } from "@carma-mapping/fuzzy-search";

/**
 * Gazetteer/selection wiring: the map flies to a gazetteer hit, and the
 * search control gets its onSelection handler.
 */
export const useFloodingSelection = (map: MaplibreMap | null) => {
  const { setSelection } = useSelection();

  const onGazetteerSelection = (selection: SearchResultItem | null) => {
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
  };

  useSelectionLibreMap({ map });

  return { onGazetteerSelection };
};
