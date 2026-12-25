import type { ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faEye,
  faFileExport,
  faPrint,
  faRotateRight,
  faShareNodes,
} from "@fortawesome/free-solid-svg-icons";

import { geoElements } from "@carma-collab/wuppertal/geoportal";

import type { CarmaTwinHelpElement } from "../types";

const publicIcon = (name: string) => (
  <img
    src={`${import.meta.env.BASE_URL}icons/${name}.png`}
    alt=""
    style={{ height: "16px" }}
  />
);

const MENU_BAR: [ReactNode, string, string][] = [
  [
    <FontAwesomeIcon icon={faRotateRight} />,
    "Aktualisieren",
    "alle sichtbaren Kartenebenen neu laden",
  ],
  [
    publicIcon("add-layers"),
    "Karteninhalte hinzufügen",
    "Inhalte suchen, ansehen und laden | externe Kartendienste: Adresse (WMS-Capabilities) markieren und in das Kartenfenster ziehen",
  ],
  [
    publicIcon("focus-off"),
    "Hintergrundkarte abschwächen",
    "Hintergrund stark durchsichtig schalten und wieder zurück",
  ],
  [
    <FontAwesomeIcon icon={faEye} />,
    "Bedienelemente ausblenden",
    "nur Karte und Info-Box zeigen | derselbe Knopf blendet alles wieder ein",
  ],
  [
    <FontAwesomeIcon icon={faFileExport} />,
    "Karte speichern",
    "Kartenebenen mit Titel und Notiz im Browser ablegen | Laden über Karteninhalte hinzufügen / Favoriten / Meine Karten",
  ],
  [
    <FontAwesomeIcon icon={faPrint} />,
    "Drucken",
    "PDF in DIN A4 mit wählbarem Format, Maßstab und Auflösung | ohne Legende",
  ],
  [
    <FontAwesomeIcon icon={faShareNodes} />,
    "Teilen",
    "Link auf den aktuellen Ausschnitt mit allen Kartenebenen kopieren",
  ],
];

const MenuBarText = () => (
  <table className="overlay-helper-ul-class" style={{ maxWidth: "600px" }}>
    <tbody>
      {MENU_BAR.map(([icon, title, text]) => (
        <tr key={title} className="border-b border-solid border-gray-300">
          <td className="py-1 pr-3 align-top">{icon}</td>
          <td className="py-1">
            <b>{title}</b>: {text}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

/** label of the home button in the help overlay */
export const cityHomeLabel = (place: string) => {
  const HomeLabel = ({ label = `Start: ${place}` }: { label?: string }) => (
    <div>
      <b>{label}</b>
    </div>
  );
  return HomeLabel;
};

export const cityHomeText = (place: string) => {
  const HomeText = ({
    destination = `auf ${place}`,
  }: {
    destination?: string;
  }) => (
    <div className="overlay-helper-ul-class" style={{ maxWidth: "600px" }}>
      <b>Klicken für Positionierung {destination} (2D und 3D)</b>
      <br />
      fester Bezugspunkt, falls Sie die Orientierung verlieren | in 3D als
      Schrägansicht
    </div>
  );
  return HomeText;
};

/**
 * The help overlay without a city's name in it. Most texts describe a control
 * and are shared with Wuppertal; menu bar and home button are its own.
 */
export const cityHelpElements = (
  place: string
): Record<string, CarmaTwinHelpElement> => {
  const elements = geoElements as Record<string, CarmaTwinHelpElement>;
  const HomeLabel = cityHomeLabel(place);
  const HomeText = cityHomeText(place);
  return {
    ...elements,
    menu: {
      ...elements["menu"],
      secondary: { content: <MenuBarText />, secondaryPos: "bottom" },
    },
    homeControl: {
      ...elements["homeControl"],
      content: <HomeLabel />,
      contentWidth: "max-content",
      secondary: { content: <HomeText />, secondaryPos: "right" },
    },
  };
};
