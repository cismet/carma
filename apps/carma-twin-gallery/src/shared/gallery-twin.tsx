import type { ReactNode } from "react";

import {
  defineCityTwin,
  setCarmaTwin,
  type CityTwinInput,
} from "@carma-twin/city";
import type { GalleryBoot } from "./boot";

/**
 * Shared views are stored where the Wuppertal geoportal's development version
 * stores them: a link holds only a key, and the city it belongs to is in the
 * address in front of it.
 */
const CONFIG_BASE_URL =
  "https://ceepr.cismet.de/config/wuppertal/_dev_geoportal/";

const LINK = { target: "_blank", rel: "noopener noreferrer" } as const;

type GalleryTwinInput = Omit<
  CityTwinInput,
  | "boot"
  | "initialView"
  | "assetBaseUrl"
  | "configBaseUrl"
  | "help"
  | "reportTo"
  | "branding"
> & {
  /** names the city's folder in `public/twins` and its mark */
  id: string;
  boot: GalleryBoot;
  accentColor: string;
  /** the city's own portal */
  portal: { name: string; url: string };
  /** where the thematic maps come from, one paragraph */
  themes: ReactNode;
  /** what the map switch shows in 3D */
  models3d: ReactNode;
  /** publisher and licence of the address list */
  addressSource: ReactNode;
  /** publisher and licence of the ground in 3D */
  terrainSource?: ReactNode;
  exampleAddress: string;
};

/**
 * Activates a city of the gallery: a trial by cismet on public services. What
 * all of them have in common is here, foremost the note that the city does not
 * run the page.
 */
export const setGalleryTwin = ({
  id,
  boot,
  accentColor,
  portal,
  themes,
  models3d,
  addressSource,
  terrainSource = (
    <>
      <a href="https://mapterhorn.com/attribution" {...LINK}>
        Mapterhorn
      </a>
      , erstellt aus den Geländemodellen der Länder.
    </>
  ),
  exampleAddress,
  ...input
}: GalleryTwinInput) => {
  const { center, zoom } = boot.firstVisitMap.defaultView;

  setCarmaTwin(
    defineCityTwin({
      ...input,
      boot,
      branding: {
        accentColor,
        logoUrl: `${import.meta.env.BASE_URL}marks/${id}.svg`,
      },
      initialView: {
        lngDeg: center[0],
        latDeg: center[1],
        zoomLeaflet256: zoom + 1,
      },
      assetBaseUrl: `${import.meta.env.BASE_URL}twins/${id}`,
      configBaseUrl: CONFIG_BASE_URL,
      reportTo: "bugs@cismet.de",
      help: {
        exampleAddress,
        models3d,
        introduction: (
          <p>
            Diese Seite zeigt öffentliche Geodaten für {input.city} mit der
            Software carmaTwin. Sie ist ein Versuch der{" "}
            <a href="https://cismet.de/" {...LINK}>
              cismet GmbH
            </a>{" "}
            und kein Angebot der Stadt. Das Portal der Stadt finden Sie unter{" "}
            <a href={portal.url} {...LINK}>
              {portal.name}
            </a>
            .
          </p>
        ),
        sources: (
          <>
            <p>{themes}</p>
            <p>
              Die Karten kommen bei jedem Aufruf direkt von den Servern ihrer
              Anbieter. Antwortet ein Dienst nicht, bleibt seine Ebene leer. Wer
              eine Karte herausgibt und unter welcher Lizenz sie steht, sagen
              die Metadaten, die bei den Karteninhalten verlinkt sind.
            </p>
            <p>Adressen für die Suche: {addressSource}</p>
            <p>Gelände in 3D: {terrainSource}</p>
          </>
        ),
        disclaimer: (
          <p>
            Die cismet GmbH übernimmt keine Gewähr dafür, dass die gezeigten
            Karten aktuell, richtig und vollständig sind oder dass die Dienste
            der Anbieter erreichbar sind. Rechtsverbindliche Auskünfte gibt nur
            die zuständige Behörde.
          </p>
        ),
        footer:
          "Versuch mit öffentlichen Kartendiensten, kein Angebot der Stadt",
      },
    })
  );
};
