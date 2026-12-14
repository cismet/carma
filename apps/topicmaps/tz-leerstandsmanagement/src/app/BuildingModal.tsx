import { Modal } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUpRightFromSquare,
  faBuilding,
  faHouse,
  faLayerGroup,
  faPlusSquare,
  faRulerCombined,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import {
  createLayerSelectors,
  useCarmaMapAPIActions,
  useCarmaMapAPISelector,
} from "@carma-mapping/carma-map-api";
import { buildingInfoFromProperties } from "./helper/leerstandHelper";
import type { BuildingInfo } from "./helper/leerstandHelper";
import { useIsDesktop } from "./hooks/useIsDesktop";
import { Fact, KV, Section, WideFooter } from "./components/datasheetParts";

/** id the datasheet asks for with addLayerById ("Kartenebene laden") */
export const BAUDENKMALE_LAYER_ID = "wuppPlanung:baudenkmale";

const GEMARKUNGEN: Record<number, string> = {
  3001: "Barmen",
  3485: "Beyenburg",
  3279: "Cronenberg",
  3278: "Dönberg",
  3135: "Elberfeld",
  3486: "Langerfeld",
  3487: "Nächstebreck",
  3267: "Ronsdorf",
  3276: "Schöller",
  3277: "Vohwinkel",
};

const gemarkungText = (nummer: number | null) => {
  if (nummer === null) return undefined;
  const name = GEMARKUNGEN[nummer];
  return name ? `${name} (${nummer})` : String(nummer);
};

/** "Wall 3, Wall 1, Neumarkt 2 a" → ["Wall 1, 3", "Neumarkt 2 a"] */
const groupByStreet = (addresses: string[]) => {
  const byStreet = new Map<string, string[]>();
  for (const address of addresses) {
    // the house number may carry a letter after a space: "Schloßbleiche 42 a"
    const match = /^(.+?)\s+(\d+(?:\s*[a-z])?)$/i.exec(address);
    const street = match ? match[1] : address;
    const number = match ? match[2] : "";
    byStreet.set(street, [...(byStreet.get(street) ?? []), number]);
  }
  return [...byStreet].map(([street, numbers]) =>
    `${street} ${numbers
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "de", { numeric: true }))
      .join(", ")}`.trim()
  );
};

const geschosseValue = (b: BuildingInfo) => {
  const og = b.geschosseOberirdisch;
  const ug = b.geschosseUnterirdisch;
  if (og && ug) {
    return (
      <>
        {og} <small className="ls-ds-fact-small">+ {ug} unterirdisch</small>
      </>
    );
  }
  if (og) return og;
  if (ug) {
    return (
      <>
        {ug} <small className="ls-ds-fact-small">unterirdisch</small>
      </>
    );
  }
  return undefined;
};

const Denkmal = ({
  baudenkmal,
}: {
  baudenkmal: NonNullable<BuildingInfo["baudenkmal"]>;
}) => {
  const { addLayerById } = useCarmaMapAPIActions();
  const layerLoaded = useCarmaMapAPISelector(
    createLayerSelectors.hasLayerById(BAUDENKMALE_LAYER_ID)
  );

  return (
    <Section header="Denkmalliste" bsStyle="success">
      <div className="ls-ds-denkmal">
        <img
          src="https://tiles.cismet.de/alkis/assets/baudenkmale.svg"
          alt=""
        />
        <p className="ls-ds-text">
          Dieses Gebäude ist ein eingetragenes Baudenkmal
          {baudenkmal.nummer && ` (Nr. ${baudenkmal.nummer})`}.
        </p>
      </div>
      {baudenkmal.eintragung && (
        <KV label="Eintragungsdatum">{baudenkmal.eintragung}</KV>
      )}
      <div className="ls-ds-links">
        {layerLoaded ? (
          <span>
            <FontAwesomeIcon icon={faPlusSquare} /> Kartenebene „Baudenkmäler“
            befindet sich in der Karte
          </span>
        ) : (
          <button
            type="button"
            className="ls-ds-link"
            onClick={() => {
              addLayerById(BAUDENKMALE_LAYER_ID).catch((e: unknown) => {
                console.error("[LEERSTAND] adding Baudenkmäler failed", e);
              });
            }}
          >
            <FontAwesomeIcon icon={faPlusSquare} /> Kartenebene „Baudenkmäler“
            laden
          </button>
        )}
        {baudenkmal.vid && (
          <a
            href={`https://www.wuppertal.de/denkmalliste-online/Detail/Show/${baudenkmal.vid}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            weitere Informationen zum Baudenkmal{" "}
            <FontAwesomeIcon
              icon={faArrowUpRightFromSquare}
              className="ls-ds-ext"
            />
          </a>
        )}
      </div>
    </Section>
  );
};

interface BuildingModalProps {
  feature?: { properties?: Record<string, unknown> };
  setOpen?: (open: boolean) => void;
  versionString?: string;
}

/** datasheet of a tapped ALKIS building, opened from the info box */
const BuildingModal = ({
  feature = {},
  setOpen = () => {},
  versionString = "???",
}: BuildingModalProps) => {
  const isDesktop = useIsDesktop();
  const close = () => setOpen(false);
  const b = buildingInfoFromProperties(feature.properties ?? {});
  if (!b) return null;

  const [first, ...more] = b.addresses;
  const title = first ?? b.mainAddress ?? "Gebäude ohne Adresse";

  const closeButton = (
    <button
      type="button"
      className="ls-ds-x"
      onClick={close}
      aria-label="Datenblatt schließen"
    >
      <FontAwesomeIcon icon={faXmark} />
    </button>
  );

  const titles = (
    <div className="ls-ds-titles">
      <div className="ls-ds-chips">
        <span className="ls-ds-chip">Datenblatt Gebäude</span>
        {b.oeffentlich && (
          <span className="ls-ds-chip">Öffentliches Gebäude</span>
        )}
        {b.baudenkmal && (
          <span className="ls-ds-chip ls-green">Baudenkmal</span>
        )}
      </div>
      <h2>{title}</h2>
      <div className="ls-ds-note">
        Registervorschau aus abgeleiteten Daten – ohne Gewähr – kein amtlicher
        Auszug
      </div>
    </div>
  );

  const content = (
    <>
      <div className="ls-ds-facts">
        <Fact
          icon={faRulerCombined}
          tone="blue"
          label="Grundfläche"
          value={
            b.grundflaeche !== null
              ? `${b.grundflaeche.toLocaleString("de-DE")} m²`
              : undefined
          }
        />
        <Fact
          icon={faLayerGroup}
          tone="navy"
          label="Geschosse"
          value={geschosseValue(b)}
        />
        <Fact icon={faHouse} tone="yellow" label="Gebäudetyp" value={b.typ} />
      </div>
      <div className="ls-ds-body">
        <Section header="Grunddaten" bsStyle="info">
          <KV label="Funktion">{b.funktion}</KV>
          <KV label="Gemarkung">{gemarkungText(b.gemarkungsnummer)}</KV>
          {more.length > 0 && (
            <KV label="Weitere Adressen">
              {groupByStreet(more).map((line) => (
                <div key={line}>{line}</div>
              ))}
            </KV>
          )}
        </Section>
        {b.baudenkmal && <Denkmal baudenkmal={b.baudenkmal} />}
      </div>
      <WideFooter version={versionString} />
    </>
  );

  if (!isDesktop) {
    return (
      <Modal
        style={{ zIndex: 2900000000 }}
        show={true}
        onHide={close}
        keyboard={false}
        enforceFocus={false}
        className="ls-ds ls-ds-phone ls-ds-bld"
        dialogClassName="ls-ds-dialog"
        aria-label={`Gebäude ${title}`}
      >
        <div className="ls-ds-scroll">
          <header className="ls-ds-head ls-ds-head-x">{titles}</header>
          {content}
        </div>
        {closeButton}
      </Modal>
    );
  }

  return (
    <Modal
      style={{ zIndex: 2900000000 }}
      show={true}
      centered
      onHide={close}
      keyboard={false}
      enforceFocus={false}
      className="ls-ds ls-ds-bld"
      dialogClassName="ls-ds-dialog"
      aria-label={`Gebäude ${title}`}
    >
      <header className="ls-ds-head">
        <div className="ls-ds-icon" aria-hidden="true">
          <FontAwesomeIcon icon={faBuilding} />
        </div>
        {titles}
        {closeButton}
      </header>
      {content}
    </Modal>
  );
};

export default BuildingModal;
