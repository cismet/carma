import { cityBackground, germanTerrain } from "@carma-twin/city";
import { setGalleryTwin } from "../../shared/gallery-twin";
import { licence } from "../../shared/licences";
import { modelOf, suits } from "../../shared/models-3d";
import { boot } from "./boot";

const LGV = `Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV), ${licence.by}`;
const model = modelOf("hamburg");

const geobasis = (
  id: string,
  title: string,
  service: string,
  layers: string
) => ({
  id,
  title,
  source: {
    type: "wms" as const,
    url: `https://geodienste.hamburg.de/${service}?`,
    layers,
  },
  attribution: "© Freie und Hansestadt Hamburg, LGV",
  inhalt: `Kartendienst (WMS) der Geobasiskarten Hamburg, je nach Maßstab verschieden gezeichnet. ${LGV}`,
  eignung:
    "Eine amtliche Karte mit Gebäuden und Straßen, nah herangezoomt auch mit Hausnummern. Sie endet an der Landesgrenze.",
});

setGalleryTwin({
  id: "hamburg",
  boot,
  city: "Hamburg",
  accentColor: "#c8102e",
  portal: {
    name: "geoportal-hamburg.de",
    url: "https://geoportal-hamburg.de/",
  },
  home: {
    place: "Rathaus Hamburg",
    lngDeg: 9.992626,
    latDeg: 53.550543,
    altitude: 13.38,
  },
  terrain: germanTerrain({ id: "hamburg", bounds: [8.9, 53, 11.2, 54.2] }),
  background: cityBackground({
    maps: [
      geobasis(
        "geobasisfarbig",
        "Geobasiskarte",
        "HH_WMS_Geobasiskarten",
        "geobasiskarten_farbig"
      ),
      geobasis(
        "geobasisgrau",
        "Geobasiskarte dunkel",
        "HH_WMS_Geobasiskarten_SG",
        "geobasiskarten_schwarzgrau"
      ),
      geobasis(
        "geobasisblau",
        "Geobasiskarte graublau",
        "HH_WMS_Geobasiskarten_GB",
        "geobasiskarten_graublau"
      ),
    ],
    aerials: [
      {
        id: "luftbild",
        title: "Luftbild unbelaubt",
        source: {
          type: "wms",
          url: "https://geodienste.hamburg.de/wms_dop_zeitreihe_unbelaubt?",
          layers: "dop_zeitreihe_unbelaubt",
        },
        attribution: "© Freie und Hansestadt Hamburg, LGV",
        inhalt: `Kartendienst (WMS) mit Orthophotos aus der unbelaubten Jahreszeit. ${LGV}. Als weitere Quelle nennt der Dienst Maxar Technologies (© 2023).`,
        eignung:
          "Weil die Bäume keine Blätter tragen, sind Straßen, Wege und Grundstücke gut zu sehen. Das Bild endet an der Landesgrenze.",
      },
    ],
    buildings3d: {
      title: "Gebäude 3D",
      options: [
        {
          styles: [model("3d-gebaeudemodell-lod2-de-12884")],
          description3d: {
            inhalt: `3D-Gebäudemodell LoD2-DE Hamburg. ${LGV}`,
            eignung: suits.lod2,
          },
        },
        {
          title: "Gebäude 3D mit Fassaden",
          styles: [model("3d-gebaeudemodell-lod3-0-hh-34570")],
          description3d: {
            inhalt: `3D-Gebäudemodell LoD3.0-HH. ${LGV}`,
            eignung: suits.textured,
          },
        },
      ],
    },
    aerial3d: {
      title: "3D-Mesh",
      options: [
        {
          styles: [model("oberflaechenmodelle-hamburg-3d-mesh-30798")],
          coversBase: true,
          description3d: {
            inhalt: `Oberflächenmodell Hamburg als 3D-Mesh. ${LGV}`,
            eignung: suits.mesh,
          },
        },
      ],
    },
  }),
  models3d:
    "In der 3D-Ansicht zeigt „Karte“ das Gebäudemodell der Stadt, wahlweise mit Fassadenfotos, und „Luftbild“ das 3D-Mesh. Weitere 3D-Modelle, zum Beispiel Straßenbäume, Verkehrszeichen und Windräder, stehen bei den Karteninhalten unter „Objekte“.",
  themes:
    "Die Themen stammen aus dem Themenbaum des Geoportals der Stadt. Fast alle Karten sind Dienste der Urban Data Platform Hamburg.",
  addressSource:
    "Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung, Datenlizenz Deutschland – Namensnennung – Version 2.0.",
  exampleAddress: "Rathausmarkt 1",
});
