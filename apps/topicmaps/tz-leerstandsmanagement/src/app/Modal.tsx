import { useContext, useState } from "react";
import type { ReactNode } from "react";
import { Modal } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import {
  faArrowUpRightFromSquare,
  faCalendarCheck,
  faCamera,
  faCircleCheck,
  faCircleQuestion,
  faCircleXmark,
  faElevator,
  faEuroSign,
  faLayerGroup,
  faPen,
  faPlus,
  faRulerCombined,
  faStore,
  faTag,
  faUtensils,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { faFileLines } from "@fortawesome/free-regular-svg-icons";
import { LightBoxDispatchContext } from "@carma-mapping/lightbox";
import type {
  LeerstandPhoto,
  LeerstandProperties,
} from "./helper/leerstandApi";
import type { createLeerstandInfoBoxControlObject } from "./helper/leerstandHelper";
import {
  formatEuro,
  kaltmieteProQm,
  kaltmieteProQmRange,
} from "./helper/leerstandHelper";
import { useIsDesktop } from "./hooks/useIsDesktop";

type DatasheetProperties = Partial<LeerstandProperties> & {
  info?: Partial<ReturnType<typeof createLeerstandInfoBoxControlObject>>;
};

interface SecondaryInfoModalProps {
  feature?: { properties?: DatasheetProperties };
  setOpen?: (open: boolean) => void;
  versionString?: string;
  Footer?: React.ComponentType<{
    close: () => void;
    version: string;
    skipCloseButton?: boolean;
  }>;
}

const parseDate = (value?: string | null) => {
  if (!value) return undefined;
  const d = new Date(value);
  return isNaN(d.getTime()) ? undefined : d;
};

const formatDate = (value?: string | null) =>
  parseDate(value)?.toLocaleDateString("de-DE") ?? (value || undefined);

const formatDateTime = (value?: string | null) => {
  const d = parseDate(value);
  if (!d) return value || undefined;
  return `${d.toLocaleDateString("de-DE")} ${d.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
};

const present = (value: ReactNode) =>
  value !== null && value !== undefined && value !== "";

const linkLabel = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
};

const availability = (verfuegbar?: string | null) => {
  const date = parseDate(verfuegbar);
  if (!date) return { text: "Verfügbar seit/ab unbekannt", known: false };
  return { text: `Verfügbar seit/ab ${formatDate(verfuegbar)}`, known: true };
};

const answerOf = (value?: string | null) => {
  const v = value?.trim().toLowerCase() ?? "";
  if (v.startsWith("ja")) return { icon: faCircleCheck, cls: "ls-yes" };
  if (v.startsWith("nein")) return { icon: faCircleXmark, cls: "ls-no" };
  return { icon: faCircleQuestion, cls: "ls-unk" };
};

const NONE = <span className="ls-ds-none">–</span>;

const Pill = ({ value }: { value?: string | null }) => {
  if (!present(value)) return NONE;
  const a = answerOf(value);
  return (
    <span className={"ls-ds-pill " + a.cls}>
      <FontAwesomeIcon icon={a.icon} />
      {value}
    </span>
  );
};

const KV = ({ label, children }: { label: string; children?: ReactNode }) => (
  <div className="ls-ds-kv">
    <span>{label}</span>
    <span>{present(children) ? children : NONE}</span>
  </div>
);

const Card = ({
  icon,
  title,
  wide,
  children,
}: {
  icon: IconDefinition;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) => (
  <section className={"ls-ds-card" + (wide ? " ls-ds-wide" : "")}>
    <h3>
      <FontAwesomeIcon icon={icon} />
      {title}
    </h3>
    {children}
  </section>
);

const Fact = ({
  icon,
  tone,
  label,
  value,
  sub,
}: {
  icon: IconDefinition;
  tone: "blue" | "yellow" | "navy" | "green";
  label: string;
  value?: ReactNode;
  sub?: ReactNode;
}) => (
  <div className={"ls-ds-fact ls-ds-" + tone}>
    <span className="ls-ds-badge">
      <FontAwesomeIcon icon={icon} fixedWidth />
    </span>
    <div className="ls-ds-fact-text">
      <div className="ls-ds-fact-k">{label}</div>
      <div className={"ls-ds-fact-v" + (present(value) ? "" : " ls-empty")}>
        {present(value) ? value : "–"}
      </div>
      {present(sub) && <div className="ls-ds-fact-sub">{sub}</div>}
    </div>
  </div>
);

const photoGroup = (foto: LeerstandPhoto) => foto.artName ?? "Fotos";

type Tab = "overview" | "photos" | "log";

/** datasheet of a Leerstand, opened from the info box (see tzb Modal.tsx) */
const SecondaryInfoModal = ({
  feature = {},
  setOpen = () => {},
  versionString = "???",
  Footer,
}: SecondaryInfoModalProps) => {
  const isDesktop = useIsDesktop();
  const [tab, setTab] = useState<Tab>("overview");
  const [filter, setFilter] = useState<string>();
  const lightBox = useContext(LightBoxDispatchContext);
  const close = () => setOpen(false);
  const p = feature.properties || {};
  const onEdit = p.info?.leerstandActions?.onEdit;
  const fotos: LeerstandPhoto[] = Array.isArray(p.fotos) ? p.fotos : [];
  const openPhoto = (index: number) => {
    if (!lightBox || !p.info?.fotos) return;
    lightBox.setAll({
      title: p.info.puretitle ?? "",
      photourls: p.info.fotos,
      caption: "",
      index,
    });
  };
  const groups = new Map<string, number>();
  for (const foto of fotos) {
    groups.set(photoGroup(foto), (groups.get(photoGroup(foto)) ?? 0) + 1);
  }
  const shown = fotos
    .map((foto, index) => ({ foto, index }))
    .filter(({ foto }) => !filter || photoGroup(foto) === filter);

  const proQm =
    p.flaechengroesse != null
      ? kaltmieteProQm(p.kaltmiete, p.flaechengroesse)
      : undefined;
  const proQmText =
    proQm !== undefined
      ? formatEuro(proQm)
      : kaltmieteProQmRange(p.kaltmiete, p.flaeche);
  const multiStorey = (p.geschosse ?? 0) > 1;
  const verfuegbar = availability(p.verfuegbar);
  const title = p.adresse || `Leerstand ${p.id ?? ""}`;

  const log: { icon: IconDefinition; title: string; text: string }[] = [];
  const by = (when?: string, who?: string | null) =>
    [who && `von ${who}`, when && `am ${when}`].filter(Boolean).join(" ");
  if (p.letzte_aenderung_nutzer || p.letzte_aenderung_zeit) {
    log.push({
      icon: faPen,
      title: "Letzte Änderung",
      text: by(
        formatDateTime(p.letzte_aenderung_zeit),
        p.letzte_aenderung_nutzer
      ),
    });
  }
  if (p.erfasser || p.erfassungsdatum) {
    log.push({
      icon: faPlus,
      title: "Erfasst",
      text: by(formatDate(p.erfassungsdatum), p.erfasser),
    });
  }
  if (p.leerstand_seit) {
    log.push({
      icon: faStore,
      title: "Leerstand seit",
      text: formatDate(p.leerstand_seit) ?? "",
    });
  }

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "overview", label: "Übersicht" },
    { key: "photos", label: "Fotos", count: fotos.length },
    { key: "log", label: "Verlauf", count: log.length },
  ];

  const edit = () => {
    close();
    onEdit?.();
  };

  const closeButton = (
    <button
      type="button"
      className={
        "ls-ds-x" + (!isDesktop && fotos.length > 0 ? " ls-ds-x-light" : "")
      }
      onClick={close}
      aria-label="Datenblatt schließen"
    >
      <FontAwesomeIcon icon={faXmark} />
    </button>
  );

  const titles = (
    <div className="ls-ds-titles">
      <div className="ls-ds-chips">
        <span className={"ls-ds-chip" + (verfuegbar.known ? " ls-green" : "")}>
          {verfuegbar.text}
        </span>
      </div>
      <h2>{title}</h2>
      {p.zus_adressangabe && (
        <div className="ls-ds-zusatz">{p.zus_adressangabe}</div>
      )}
    </div>
  );

  const facts = (
    <div className="ls-ds-facts">
      <Fact
        icon={faRulerCombined}
        tone="blue"
        label="Fläche"
        value={
          p.flaechengroesse != null
            ? `${Number(p.flaechengroesse).toLocaleString("de-DE")} m²`
            : p.flaeche?.name
        }
        sub={p.flaechengroesse != null ? p.flaeche?.name : undefined}
      />
      <Fact
        icon={faEuroSign}
        tone="yellow"
        label="Nettokaltmiete"
        value={p.kaltmiete != null ? formatEuro(p.kaltmiete) : undefined}
        sub={proQmText ? `${proQmText} pro m²` : undefined}
      />
      <Fact
        icon={faLayerGroup}
        tone="navy"
        label="Geschosse"
        value={p.geschosse}
      />
      <Fact
        icon={faCalendarCheck}
        tone="green"
        label="Verfügbar seit/ab"
        value={formatDate(p.verfuegbar) ?? "unbekannt"}
      />
    </div>
  );

  const tabBar = (
    <div className="ls-ds-tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={t.key === tab}
          onClick={() => setTab(t.key)}
        >
          {t.label}
          {t.count !== undefined && (
            <span className="ls-ds-count">{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );

  const overview = (
    <div className="ls-ds-grid">
      <Card icon={faStore} title="Nutzung">
        <KV label="Vorherige Nutzungsart">{p.nutzungsart}</KV>
        <KV label="Vorherige Nutzung">{p.vorherige_nutzung}</KV>
      </Card>
      <Card icon={faTag} title="Verfügbarkeit">
        <KV label="Leerstand seit">
          {formatDate(p.leerstand_seit) ?? "unbekannt"}
        </KV>
        <KV label="Quelle">{p.quelle}</KV>
        <KV label="Link">
          {p.link && (
            <a href={p.link} target="_blank" rel="noreferrer" title={p.link}>
              {linkLabel(p.link)}{" "}
              <FontAwesomeIcon
                icon={faArrowUpRightFromSquare}
                className="ls-ds-ext"
              />
            </a>
          )}
        </KV>
      </Card>
      <Card icon={faElevator} title="Aufzüge">
        {multiStorey ? (
          <>
            <KV label="Rolltreppe">
              <Pill value={p.rolltreppe} />
            </KV>
            <KV label="Personenaufzug">
              <Pill value={p.personenaufzug} />
            </KV>
            <KV label="Lastenaufzug">
              <Pill value={p.lastenaufzug} />
            </KV>
          </>
        ) : (
          <p className="ls-ds-text ls-ds-muted">–</p>
        )}
      </Card>
      <Card icon={faUtensils} title="Gastronomie">
        <KV label="Für Gastronomie interessant">
          <Pill value={p.gastronomie} />
        </KV>
        {p.gastronomie_begruendung && (
          <p className="ls-ds-text">{p.gastronomie_begruendung}</p>
        )}
      </Card>
      <Card icon={faFileLines} title="Beschreibung" wide>
        <div className="ls-ds-desc">
          <div>
            <span className="ls-ds-sub">Ausstattung</span>
            <p>{p.ausstattung || NONE}</p>
          </div>
          <div>
            <span className="ls-ds-sub">Sonstige Hinweise</span>
            <p>{p.sonstige_hinweise || NONE}</p>
          </div>
        </div>
      </Card>
    </div>
  );

  const photos =
    fotos.length === 0 ? (
      <div className="ls-ds-empty">Keine Fotos vorhanden</div>
    ) : (
      <>
        {groups.size > 1 && (
          <div className="ls-ds-filter">
            <button
              type="button"
              aria-pressed={!filter}
              onClick={() => setFilter(undefined)}
            >
              Alle <span>{fotos.length}</span>
            </button>
            {[...groups.entries()].map(([name, count]) => (
              <button
                key={name}
                type="button"
                aria-pressed={filter === name}
                onClick={() => setFilter(name)}
              >
                {name} <span>{count}</span>
              </button>
            ))}
          </div>
        )}
        <div className="ls-ds-photos">
          {shown.map(({ foto, index }) => (
            <button
              key={foto.link}
              type="button"
              className="ls-ds-thumb"
              onClick={() => openPhoto(index)}
              aria-label={`${photoGroup(foto)}, Foto ${index + 1} vergrößern`}
            >
              <img
                src={foto.link}
                alt={foto.beschreibung ?? photoGroup(foto)}
                loading="lazy"
              />
              {!filter && (
                <span className="ls-ds-plabel">{photoGroup(foto)}</span>
              )}
            </button>
          ))}
        </div>
      </>
    );

  const history =
    log.length === 0 ? (
      <div className="ls-ds-empty">Kein Verlauf vorhanden</div>
    ) : (
      <ol className="ls-ds-log">
        {log.map((e) => (
          <li key={e.title}>
            <span className="ls-ds-dot">
              <FontAwesomeIcon icon={e.icon} />
            </span>
            <div>
              <b>{e.title}</b>
              <span>{e.text}</span>
            </div>
          </li>
        ))}
      </ol>
    );

  const tabContent =
    tab === "overview" ? overview : tab === "photos" ? photos : history;

  const legal = Footer && (
    <div className="ls-ds-legal">
      <Footer close={close} version={versionString} skipCloseButton />
    </div>
  );

  const editButton = onEdit && (
    <button type="button" className="ls-btn ls-pri ls-ds-edit" onClick={edit}>
      <FontAwesomeIcon icon={faPen} />
      Bearbeiten
    </button>
  );

  if (!isDesktop) {
    return (
      <Modal
        style={{ zIndex: 2900000000 }}
        show={true}
        onHide={close}
        keyboard={false}
        enforceFocus={false}
        className="ls-ds ls-ds-phone"
        dialogClassName="ls-ds-dialog"
        aria-label={title}
      >
        <div className="ls-ds-scroll">
          {fotos.length > 0 && (
            <button
              type="button"
              className="ls-ds-hero"
              onClick={() => openPhoto(0)}
              aria-label="Fotos ansehen"
            >
              <img src={fotos[0].link} alt={photoGroup(fotos[0])} />
              <span className="ls-ds-hero-n">
                <FontAwesomeIcon icon={faCamera} /> {fotos.length}{" "}
                {fotos.length === 1 ? "Foto" : "Fotos"}
              </span>
            </button>
          )}
          <header
            className={"ls-ds-head" + (fotos.length ? "" : " ls-ds-head-x")}
          >
            {titles}
          </header>
          {facts}
          {tabBar}
          <div className="ls-ds-body">{tabContent}</div>
          {legal}
        </div>
        {closeButton}
        {editButton && <footer className="ls-ds-ft">{editButton}</footer>}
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
      className="ls-ds"
      dialogClassName="ls-ds-dialog"
      aria-label={title}
    >
      <header className="ls-ds-head">
        {fotos.length > 0 && (
          <button
            type="button"
            className="ls-ds-cover"
            onClick={() => setTab("photos")}
            aria-label="Fotos anzeigen"
          >
            <img src={fotos[0].link} alt={photoGroup(fotos[0])} />
            <span className="ls-ds-cover-n">
              <FontAwesomeIcon icon={faCamera} /> {fotos.length}
            </span>
          </button>
        )}
        {titles}
        {closeButton}
      </header>
      {facts}
      {tabBar}
      <div className="ls-ds-body">{tabContent}</div>
      <footer className="ls-ds-ft">
        {legal}
        <span className="ls-spacer" />
        {editButton}
      </footer>
    </Modal>
  );
};

export default SecondaryInfoModal;
