import type { ReactNode } from "react";
import { Modal } from "react-bootstrap";
import {
  faArrowUpRightFromSquare,
  faInfoCircle,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type {
  LeerstandPhoto,
  LeerstandProperties,
} from "./helper/leerstandApi";
import {
  formatEuro,
  kaltmieteProQm,
  kaltmieteProQmRange,
} from "./helper/leerstandHelper";

interface SecondaryInfoModalProps {
  feature?: { properties?: Partial<LeerstandProperties> };
  setOpen?: (open: boolean) => void;
  versionString?: string;
  Footer?: React.ComponentType<{
    close: () => void;
    version: string;
    skipCloseButton?: boolean;
  }>;
}

const formatDate = (value?: string | null) => {
  if (!value) return undefined;
  const d = new Date(value);
  return isNaN(d.getTime()) ? value : d.toLocaleDateString("de-DE");
};

const formatDateTime = (value?: string | null) => {
  if (!value) return undefined;
  const d = new Date(value);
  return isNaN(d.getTime())
    ? value
    : `${d.toLocaleDateString("de-DE")} ${d.toLocaleTimeString("de-DE", {
        hour: "2-digit",
        minute: "2-digit",
      })}`;
};

const present = (value: ReactNode) =>
  value !== null && value !== undefined && value !== "";

/** the full URL wraps over many lines, the host name is enough to recognise it */
const linkLabel = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
};

const Fact = ({
  label,
  value,
  sub,
}: {
  label: string;
  value?: ReactNode;
  sub?: ReactNode;
}) => (
  <div className="ls-info-fact">
    <div className="ls-info-fact-k">{label}</div>
    <div className={"ls-info-fact-v" + (present(value) ? "" : " ls-empty")}>
      {present(value) ? value : "–"}
    </div>
    {present(sub) && <div className="ls-info-fact-sub">{sub}</div>}
  </div>
);

const Row = ({ label, value }: { label: string; value?: ReactNode }) => (
  <div className="ls-row">
    <div className="ls-row-k">{label}</div>
    <div className={"ls-row-v" + (present(value) ? "" : " ls-empty")}>
      {present(value) ? value : "–"}
    </div>
  </div>
);

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <section className="ls-info-sec">
    <h3 className="ls-lbl">{title}</h3>
    {children}
  </section>
);

/** datasheet of a Leerstand, opened from the info box (see tzb Modal.tsx) */
const SecondaryInfoModal = ({
  feature = {},
  setOpen = () => {},
  versionString = "???",
  Footer,
}: SecondaryInfoModalProps) => {
  const close = () => setOpen(false);
  const p = feature.properties || {};
  const fotos: LeerstandPhoto[] = Array.isArray(p.fotos) ? p.fotos : [];
  const groups = new Map<string, LeerstandPhoto[]>();
  for (const foto of fotos) {
    const key = foto.artName ?? "Fotos";
    groups.set(key, [...(groups.get(key) ?? []), foto]);
  }

  const proQm =
    p.flaechengroesse != null
      ? kaltmieteProQm(p.kaltmiete, p.flaechengroesse)
      : undefined;
  const proQmText =
    proQm !== undefined
      ? formatEuro(proQm)
      : kaltmieteProQmRange(p.kaltmiete, p.flaeche);
  const multiStorey = (p.geschosse ?? 0) > 1;
  const erfasst = [p.erfasser, formatDate(p.erfassungsdatum)]
    .filter(Boolean)
    .join(" am ");
  const geaendert = [
    p.letzte_aenderung_nutzer,
    formatDateTime(p.letzte_aenderung_zeit),
  ]
    .filter(Boolean)
    .join(" am ");

  return (
    <Modal
      style={{ zIndex: 2900000000 }}
      height="100%"
      size="lg"
      show={true}
      onHide={close}
      keyboard={false}
      dialogClassName="modal-dialog-scrollable"
      className="ls-info"
    >
      <Modal.Header
        closeButton
        style={{
          backgroundColor: "#fafafa",
          borderBottom: "1px solid #e0e0e0",
          padding: "12px 20px",
        }}
      >
        <Modal.Title
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            margin: 0,
          }}
        >
          <FontAwesomeIcon icon={faInfoCircle} style={{ fontSize: "18px" }} />
          <span>Leerstand</span>
        </Modal.Title>
      </Modal.Header>
      <Modal.Body id="myMenu" key="leerstand.secondaryInfo">
        <h2 className="ls-info-title">
          {p.adresse || `Leerstand ${p.id ?? ""}`}
        </h2>
        {p.zus_adressangabe && (
          <div className="ls-info-subtitle">{p.zus_adressangabe}</div>
        )}

        <div className="ls-info-facts">
          <Fact
            label="Fläche"
            value={
              p.flaechengroesse != null
                ? `${p.flaechengroesse} m²`
                : p.flaeche?.name
            }
            sub={p.flaechengroesse != null ? p.flaeche?.name : undefined}
          />
          <Fact
            label="Nettokaltmiete"
            value={p.kaltmiete != null ? formatEuro(p.kaltmiete) : undefined}
            sub={proQmText ? `${proQmText} pro m²` : undefined}
          />
          <Fact label="Geschosse" value={p.geschosse} />
          <Fact
            label="Verfügbar seit/ab"
            value={formatDate(p.verfuegbar) ?? "unbekannt"}
          />
        </div>

        <Section title="Objekt">
          <div className="ls-rows">
            <Row label="Vorherige Nutzungsart" value={p.nutzungsart} />
            <Row label="Vorherige Nutzung" value={p.vorherige_nutzung} />
            {multiStorey && (
              <>
                <Row label="Rolltreppe" value={p.rolltreppe} />
                <Row label="Personenaufzug" value={p.personenaufzug} />
                <Row label="Lastenaufzug" value={p.lastenaufzug} />
              </>
            )}
            <Row
              label="Für Gastronomie interessant"
              value={
                p.gastronomie_begruendung ? (
                  <>
                    {p.gastronomie}
                    <div className="ls-info-note">
                      {p.gastronomie_begruendung}
                    </div>
                  </>
                ) : (
                  p.gastronomie
                )
              }
            />
            <Row label="Ausstattung" value={p.ausstattung} />
            <Row label="Sonstige Hinweise" value={p.sonstige_hinweise} />
          </div>
        </Section>

        <Section title="Vermarktung">
          <div className="ls-rows">
            <Row
              label="Leerstand seit"
              value={formatDate(p.leerstand_seit) ?? "unbekannt"}
            />
            <Row label="Quelle" value={p.quelle} />
            <Row
              label="Link"
              value={
                p.link && (
                  <a
                    href={p.link}
                    target="_blank"
                    rel="noreferrer"
                    title={p.link}
                  >
                    {linkLabel(p.link)}{" "}
                    <FontAwesomeIcon
                      icon={faArrowUpRightFromSquare}
                      style={{ fontSize: "0.8em" }}
                    />
                  </a>
                )
              }
            />
          </div>
        </Section>

        <Section title={fotos.length ? `Fotos (${fotos.length})` : "Fotos"}>
          {fotos.length === 0 ? (
            <div className="ls-note ls-note-plain">Keine Fotos vorhanden</div>
          ) : (
            [...groups.entries()].map(([name, groupFotos]) => (
              <div key={name} className="ls-info-photo-group">
                <div className="ls-info-photo-title">{name}</div>
                <div className="ls-info-photos">
                  {groupFotos.map((foto) => (
                    <a
                      key={foto.link}
                      href={foto.link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <img
                        src={foto.link}
                        alt={foto.beschreibung ?? name}
                        loading="lazy"
                      />
                    </a>
                  ))}
                </div>
              </div>
            ))
          )}
        </Section>

        {(erfasst || geaendert) && (
          <div className="ls-info-meta">
            {erfasst && <div>Erfasst von {erfasst}</div>}
            {geaendert && <div>Zuletzt geändert von {geaendert}</div>}
          </div>
        )}
      </Modal.Body>
      <Modal.Footer>
        {Footer && (
          <Footer close={close} version={versionString} skipCloseButton />
        )}
      </Modal.Footer>
    </Modal>
  );
};

export default SecondaryInfoModal;
