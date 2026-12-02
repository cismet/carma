import { useEffect } from "react";
import { notification } from "antd";
import type maplibregl from "maplibre-gl";

import { PROJ4_CONVERTERS } from "@carma-commons/utils";
import type { LibreLayer } from "@carma-mapping/engines/maplibre";

import verwallungBuchenhofen from "../assets/verwallung_buchenhofen.jpg";

import "./notification.css";

/** the notes showed from Leaflet zoom 15 on, MapLibre zoom 14 */
const NOTES_MIN_ZOOM = 14;
const NOTES_LAYER_ID = "floodingmap-notes";

/** the Buchenhofen embankment in EPSG:25832 */
const VERWALLUNG_BUCHENHOFEN_25832: [number, number][] = [
  [368043.676437766698655, 5676525.963603848591447],
  [368041.171716528595425, 5676517.687178406864405],
  [368033.523264054383617, 5676501.636237950995564],
  [368029.861790541559458, 5676495.571767030283809],
  [368026.230118451057933, 5676492.490382947959006],
  [368017.661486109893303, 5676482.040845761075616],
  [367994.522286957013421, 5676456.141996456310153],
  [367961.815677566861268, 5676422.267261624336243],
  [367957.681950073456392, 5676418.677475395612419],
  [367953.456048162013758, 5676415.229987622238696],
  [367934.176534931524657, 5676404.578393472358584],
  [367922.151651694264729, 5676396.840588394552469],
  [367903.095008297415916, 5676382.548005810938776],
  [367889.818441525159869, 5676374.128784242086112],
  [367883.382448344898876, 5676371.418208005838096],
  [367880.077336958842352, 5676369.520937147550285],
  [367872.257520554878283, 5676362.960348828695714],
  [367843.747790474153589, 5676346.650158660486341],
  [367825.151698345318437, 5676332.89944071136415],
  [367797.702576033421792, 5676309.409271753393114],
  [367794.451623967266642, 5676313.208128248341382],
  [367822.03590165451169, 5676336.81395928747952],
  [367841.01060952647822, 5676350.844641340896487],
  [367869.386479444510769, 5676367.078251172788441],
  [367877.203463040990755, 5676373.636462853290141],
  [367881.159151655214373, 5676375.907191992737353],
  [367887.493158474506345, 5676378.574815758503973],
  [367900.251791702059563, 5676386.665594187565148],
  [367919.295148304838222, 5676400.94821160659194],
  [367931.6118650684366, 5676408.873806526884437],
  [367950.644151837273967, 5676419.388812377117574],
  [367954.461649926612154, 5676422.503124603070319],
  [367958.371322433988098, 5676425.898338377475739],
  [367990.85811304312665, 5676459.545403541997075],
  [368013.862313890655059, 5676485.293154237791896],
  [368022.650481548742391, 5676496.010417050682008],
  [368026.00380945764482, 5676498.855632970109582],
  [368029.115535946388263, 5676504.009562047198415],
  [368036.495483470498584, 5676519.497021593153477],
  [368038.859162232431117, 5676527.307396152988076],
  [368041.279845068231225, 5676536.779503624886274],
  [368046.12415493093431, 5676535.541496373713017],
  [368043.676437766698655, 5676525.963603848591447],
];

const VERWALLUNG_RING: [number, number][] = VERWALLUNG_BUCHENHOFEN_25832.map(
  (point) => PROJ4_CONVERTERS.CRS25832.inverse(point) as [number, number]
);

const NOTE = {
  titel: "Klärwerk Buchenhofen",
  kategorie: "Verwallung",
  beschreibung: (
    <div>
      <div>
        Die Verwallung Buchenhofen ist ein insgesamt etwa 342 m langer
        zweigeteilter Deich, der im Zeitraum 1970 bis 1973 durch den
        Wupperverband errichtet wurde, um das Klärwerk Buchenhofen vor einem
        Hochwasser der Wupper zu schützen. Die Verwallung ist ein "nicht
        ausgebauter Deich", es fehlen also einige nach heutigem Stand der
        Technik erforderliche konstruktive Elemente zum Schutz des Deiches vor
        Beschädigung durch Hochwasser. Der Deich erhebt sich an seinen höchsten
        Stellen etwa 2,5 bis 3 m über den normalen, regulierten Wasserstand der
        Wupper.
      </div>
      <img width="100%" src={verwallungBuchenhofen} alt="Verwallung Buchenhofen" />
      <div>(c) Stadt Wuppertal, Befliegung vom 16.03.2022</div>
    </div>
  ),
};

/** the notes on flood protection structures, drawn while HW-Schutz is on */
export const NOTES_LAYER: LibreLayer = {
  type: "vector",
  name: NOTES_LAYER_ID,
  carmaLayerId: NOTES_LAYER_ID,
  style: {
    version: 8,
    sources: {
      [NOTES_LAYER_ID]: {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "Polygon", coordinates: [VERWALLUNG_RING] },
        },
      },
    },
    layers: [
      {
        id: NOTES_LAYER_ID,
        type: "fill",
        source: NOTES_LAYER_ID,
        minzoom: NOTES_MIN_ZOOM,
        paint: { "fill-color": "#AAFF00", "fill-opacity": 0.7 },
      },
    ],
  },
};

/** ray casting; the embankment is small enough to treat lng/lat as flat */
const isInRing = ([x, y]: [number, number], ring: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
};

const isOnNote = (map: maplibregl.Map, lngLat: maplibregl.LngLat) =>
  map.getZoom() >= NOTES_MIN_ZOOM && isInRing([lngLat.lng, lngLat.lat], VERWALLUNG_RING);

/**
 * A click on a note shows its text, one at a time; the pointer and a tooltip
 * mark it on hover. The layer ids of a composed style carry a prefix, so the
 * hit is tested against the note's own geometry.
 */
export const useNotesInteraction = (map: maplibregl.Map | null, enabled: boolean) => {
  useEffect(() => {
    if (!map || !enabled) return;
    let shown = false;
    let hovering = false;
    const canvas = map.getCanvas();
    const onClick = (event: maplibregl.MapMouseEvent) => {
      if (shown || !isOnNote(map, event.lngLat)) return;
      shown = true;
      notification.info({
        style: { width: 440, marginTop: 30, marginRight: -13 },
        duration: 15,
        message: (
          <span>
            <b>{NOTE.titel}</b> - {NOTE.kategorie}
          </span>
        ),
        description: NOTE.beschreibung,
        placement: "topRight",
        onClose: () => {
          shown = false;
        },
      });
    };
    const onMouseMove = (event: maplibregl.MapMouseEvent) => {
      const over = isOnNote(map, event.lngLat);
      if (over === hovering) return;
      hovering = over;
      canvas.style.cursor = over ? "pointer" : "";
      canvas.title = over ? `${NOTE.kategorie}\nKlicken Sie für mehr Informationen` : "";
    };
    map.on("click", onClick);
    map.on("mousemove", onMouseMove);
    return () => {
      map.off("click", onClick);
      map.off("mousemove", onMouseMove);
      if (hovering) {
        canvas.style.cursor = "";
        canvas.title = "";
      }
    };
  }, [map, enabled]);
};
