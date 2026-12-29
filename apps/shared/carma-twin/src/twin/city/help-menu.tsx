import { useContext, type ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChevronDown,
  faLayerGroup,
  faLocationArrow,
  faMapMarker,
  faMinus,
  faPlus,
  faPrint,
  faFileExport,
  faSearchLocation,
  faShareNodes,
  faStar,
} from "@fortawesome/free-solid-svg-icons";
import { UIDispatchContext } from "react-cismap/contexts/UIContextProvider";
import GenericModalMenuSection from "react-cismap/topicmaps/menu/Section";

import type { CarmaTwinMenuContext } from "../types";

/** what the help menu says about one city, everything else is the same */
export type CityHelp = {
  /** first paragraph of the menu: what this portal is and who runs it */
  introduction: ReactNode;
  /** extra section on where the maps and data come from */
  sources: ReactNode;
  disclaimer: ReactNode;
  /** the footer's lines below the version */
  footer: ReactNode;
  /** what the switch "Karte / Luftbild" shows in 3D; none: no 3D paragraph */
  models3d?: ReactNode;
  /** an address to try in the search field */
  exampleAddress: string;
};

type OverlayLinkProps = {
  show?: (key?: string) => void;
  target?: string;
  children: ReactNode;
};

/** opens the help overlay, on one control if `target` names it */
const OverlayLink = ({ show, target, children }: OverlayLinkProps) => (
  <span className="hide-on-small-screens">
    {" "}
    <a className="renderAsLink" onClick={() => show?.(target)}>
      {children}
    </a>
  </span>
);

type SectionProps = { show?: (key?: string) => void; help: CityHelp };

const Section = ({
  id,
  title,
  color = "info",
  children,
}: {
  id: string;
  title: string;
  color?: string;
  children: ReactNode;
}) => (
  <GenericModalMenuSection
    sectionKey={id}
    sectionTitle={title}
    sectionBsStyle={color}
    sectionContent={<div>{children}</div>}
  />
);

const Sources = ({ help }: SectionProps) => (
  <Section id="datengrundlage" title="Karten und Daten">
    {help.sources}
  </Section>
);

const Background = ({ show, help }: SectionProps) => (
  <Section id="hintergrundkarte" title="Hintergrundkarte auswählen">
    <p>
      Mit dem Schalter „Karte / Luftbild“ oben rechts wechseln Sie zwischen
      einer Karte und einem Luftbild. Das Symbol{" "}
      <FontAwesomeIcon icon={faLayerGroup} /> daneben öffnet einen Dialog mit
      weiteren Hintergrundkarten. Unter „Informationen“ steht dort, was die
      gewählte Karte zeigt, wofür sie sich eignet und unter welcher Lizenz ihre
      Daten stehen. Die Auswahl gilt sofort und bleibt im Schalter gespeichert.
      <OverlayLink show={show} target="HINTERGRUND">
        (s. Hilfefolie)
      </OverlayLink>
    </p>
    {help.models3d && <p>{help.models3d}</p>}
  </Section>
);

const Positioning = ({ show, help }: SectionProps) => (
  <Section id="positionieren" title="In Karte positionieren">
    <p>
      Mit <FontAwesomeIcon icon={faPlus} /> und{" "}
      <FontAwesomeIcon icon={faMinus} /> oben links vergrößern und verkleinern
      Sie die Ansicht in festen Stufen. Mit Maus oder Touch-Gesten verschieben
      und zoomen Sie frei.
      <OverlayLink show={show} target="CENTER">
        (s. Hilfefolie)
      </OverlayLink>
    </p>
    <p>
      Einen Ort finden Sie über das Eingabefeld „Wohin?“ unten links. Schon nach
      dem ersten Zeichen erscheint eine Trefferliste, die mit jedem weiteren
      Zeichen genauer wird. Die Suche verträgt Tippfehler und Abkürzungen.
      Hausnummern geben Sie hinter der Straße ein, zum Beispiel „
      {help.exampleAddress}“. Ein Klick auf einen Treffer zentriert die Karte
      und setzt einen Marker. Das Symbol <FontAwesomeIcon icon={faMapMarker} />{" "}
      links neben dem Feld wird dabei zu einem x, mit dem Sie den Marker wieder
      entfernen.
      <OverlayLink show={show} target="GAZETTEER_SUCHE">
        (s. Hilfefolie)
      </OverlayLink>
    </p>
    <p>
      In der 3D-Ansicht steht über dem 2D-3D-Schalter eine Kompassnadel. Halten
      Sie auf ihr die linke Maustaste gedrückt und bewegen Sie die Maus, um die
      Ansicht zu drehen und zu kippen. Ein Klick richtet die Ansicht nach Norden
      aus.
    </p>
  </Section>
);

const Contents = ({ show }: SectionProps) => (
  <Section id="karteninhalte" title="Karteninhalte hinzufügen">
    <p>
      Das Kartensymbol mit dem Pluszeichen in der Menüleiste öffnet den Dialog
      „Karteninhalte hinzufügen“. Links wählen Sie die Art des Inhalts, zum
      Beispiel Kartenebenen oder Objekte, oben das Thema. Mit{" "}
      <FontAwesomeIcon icon={faPlus} /> auf einer Kachel kommt der Inhalt in die
      Karte, mit <FontAwesomeIcon icon={faStar} /> merken Sie ihn sich unter
      „Favoriten“. <FontAwesomeIcon icon={faChevronDown} /> klappt Beschreibung,
      Metadaten und eine Vorschau auf.
      <OverlayLink show={show} target="MENULEISTE">
        (s. Hilfefolie)
      </OverlayLink>
    </p>
    <p>
      Am schnellsten geht es über das Suchfeld oben im Dialog. Es durchsucht
      Titel, Beschreibungen und Schlagwörter aller Inhalte.
    </p>
    <p>
      Auch fremde Kartendienste lassen sich laden: Ziehen Sie die Adresse eines
      WMS (den Capabilities-Link) mit der Maus in das Kartenfenster. Die Ebenen
      des Dienstes stehen dann im selben Dialog unter „Externe Dienste“.
    </p>
    <p>
      Favoriten und gespeicherte Karten liegen im Speicher Ihres Browsers. Wenn
      Sie ihn leeren, sind sie weg.
    </p>
  </Section>
);

const Inspecting = ({ show }: SectionProps) => (
  <Section id="untersuchen" title="Karteninhalte untersuchen">
    <p>
      Jede hinzugefügte Kartenebene hat eine Schaltfläche in der Reihe über der
      Karte. Die Reihenfolge entspricht dem Kartenstapel: links unten, rechts
      oben. Sie ändern sie durch Ziehen. Ein Klick auf eine Schaltfläche zeigt
      die Regler für Sichtbarkeit und Transparenz,{" "}
      <FontAwesomeIcon icon={faChevronDown} /> klappt dort Beschreibung und
      Legende auf.
      <OverlayLink show={show} target="LAYERBUTTONS">
        (s. Hilfefolie)
      </OverlayLink>
    </p>
    <p>
      Was an einer Stelle liegt, erfahren Sie über die Sachdatenabfrage{" "}
      <FontAwesomeIcon icon={faSearchLocation} /> in der linken Werkzeugleiste.
      Ein Klick in die Karte fragt dann alle sichtbaren Ebenen ab, die Auskunft
      geben können. Man erkennt sie am blauen Strich unter ihrer Schaltfläche.
      Die Ergebnisse stehen unten rechts in der Info-Box, dazu die Koordinaten
      der Stelle. Gibt es mehrere Ergebnisse, liegen die Boxen hintereinander,
      ein Klick auf eine hintere holt sie nach vorn.
      <OverlayLink show={show} target="SACHDATENABFRAGE">
        (s. Hilfefolie)
      </OverlayLink>
    </p>
  </Section>
);

const Printing = ({ show }: SectionProps) => (
  <Section id="drucken" title="Karten drucken und teilen">
    <p>
      <FontAwesomeIcon icon={faFileExport} /> „Karte speichern“ legt die
      aktuellen Kartenebenen unter einem Titel in Ihrem Browser ab. Sie finden
      sie wieder unter „Favoriten“, „Meine Karten“.
    </p>
    <p>
      <FontAwesomeIcon icon={faPrint} /> „Drucken“ erzeugt eine PDF-Datei in DIN
      A4. Format, Maßstab und Auflösung stellen Sie im Dialog ein, den
      Ausschnitt verschieben Sie in der Vorschau. Die Datei enthält nur die
      Karte, keine Legende. Bei hoher Auflösung werden Schrift und Linien klein,
      für viele Karten sind 100 dpi am besten lesbar.
    </p>
    <p>
      <FontAwesomeIcon icon={faShareNodes} /> „Teilen“ kopiert einen Link, der
      das Portal mit demselben Ausschnitt und denselben Ebenen öffnet.
      <OverlayLink show={show} target="MENULEISTE">
        (s. Hilfefolie)
      </OverlayLink>
    </p>
  </Section>
);

const Measuring = ({ show }: SectionProps) => (
  <Section id="messen" title="Zeichnen und Messen">
    <p>
      Der Messungsmodus in der linken Werkzeugleiste misst in der Karte Punkte,
      Strecken und Flächen. Auf Geräten mit Touch-Bildschirm gibt es ihn nicht.
      Während Sie zeichnen, steht das Ergebnis in der Info-Box. Halten Sie die
      Alt-Taste gedrückt, wenn der Zeiger nicht an den Punkten von Vektorkarten
      einrasten soll.
      <OverlayLink show={show} target="MESSUNGEN">
        (s. Hilfefolie)
      </OverlayLink>
    </p>
    <p>
      Messungen bleiben im Browser gespeichert. Sie können sie als GeoJSON-Datei
      ablegen oder unter „Objekte“, „Meine Messungen“ behalten. Eine solche
      Datei laden Sie, indem Sie sie in das Kartenfenster ziehen.
    </p>
    <p>
      In der 2D-Karte werden Strecken und Flächen auf der Erdoberfläche
      gerechnet, die Verzerrung der Webkarte ist also herausgerechnet. Höhen
      gehen nicht ein: An einem Hang ist der Weg länger als die gemessene
      Strecke.
    </p>
  </Section>
);

const Mobile = () => (
  <Section id="standort" title="Nutzung auf mobilen Geräten" color="success">
    <p>
      Das Portal ist für große Bildschirme gemacht und läuft auch auf Tablet und
      Smartphone. Auf kleinen Bildschirmen steuern Sie alle Kartenebenen über{" "}
      <FontAwesomeIcon icon={faLayerGroup} />, die Hilfefolie entfällt.
    </p>
    <p>
      „Mein Standort“ <FontAwesomeIcon icon={faLocationArrow} /> zentriert die
      Karte auf Ihre Position und führt sie mit. Sobald Sie die Karte selbst
      verschieben, bleibt der Ausschnitt stehen, die Position wird weiter
      angezeigt. Ein weiteres Antippen schaltet die Anzeige ab.
    </p>
  </Section>
);

const Disclaimer = ({ help }: SectionProps) => (
  <Section id="haftungsausschluss" title="Haftungsausschluss" color="danger">
    {help.disclaimer}
  </Section>
);

/**
 * The help menu of a city that has no help texts of its own: the operation of
 * the app, plus what `help` says about the city.
 */
export const cityHelpMenu =
  (help: CityHelp) =>
  ({
    versionString,
    footerTitle,
    footerLogoUrl,
    showOverlayFromOutside,
    isLoginFormVisible,
    loginForm,
    loginFormTrigger,
  }: CarmaTwinMenuContext) => {
    const show = showOverlayFromOutside;

    // the menu reads its sections as a list, so they come from one component
    const MenuSections = () => {
      useContext(UIDispatchContext);
      return [
        <Sources key="sources" help={help} />,
        <Background key="background" show={show} help={help} />,
        <Positioning key="positioning" show={show} help={help} />,
        <Contents key="contents" show={show} help={help} />,
        <Inspecting key="inspecting" show={show} help={help} />,
        <Printing key="printing" show={show} help={help} />,
        <Measuring key="measuring" show={show} help={help} />,
        <Mobile key="mobile" />,
        <Disclaimer key="disclaimer" help={help} />,
      ] as unknown as JSX.Element;
    };

    return {
      menuIcon: "info",
      menuTitle: (
        <div className="flex w-full items-center justify-between">
          <span>Kompaktanleitung und Hintergrundinformationen</span>
          {loginForm && loginFormTrigger}
        </div>
      ),
      menuIntroduction: (
        <div className="flex w-full flex-col">
          {isLoginFormVisible && loginForm}
          <div>{help.introduction}</div>
          <p>
            Die farbigen Schaltflächen erklären die Bedienung.
            <span className="hide-on-small-screens">
              {" "}
              Eine{" "}
              <a className="renderAsLink" onClick={() => show?.()}>
                Hilfefolie
              </a>{" "}
              beschriftet die Bedienelemente direkt über der Karte.
            </span>
          </p>
        </div>
      ),
      menuSections: <MenuSections />,
      menuFooter: (
        <div className="flex items-center text-[11px] leading-[17.5px]">
          <div className="grow">
            <b>
              {footerTitle ?? "carmaTwin"} {versionString}
            </b>{" "}
            von{" "}
            <a href="https://cismet.de/" target="_blank" rel="noreferrer">
              cismet GmbH
            </a>{" "}
            auf Basis von{" "}
            <a href="https://maplibre.org/" target="_blank" rel="noreferrer">
              MapLibre
            </a>{" "}
            und{" "}
            <a
              href="https://github.com/cismet/carma"
              target="_blank"
              rel="noreferrer"
            >
              carma
            </a>
            <br />
            {help.footer}
          </div>
          {footerLogoUrl && <img src={footerLogoUrl} alt="" className="h-14" />}
        </div>
      ),
      modalTitleStyle: {
        display: "flex",
        width: "100%",
        alignItems: "center",
        gap: "4px",
      },
    };
  };
