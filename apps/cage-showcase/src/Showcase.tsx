import { Fragment, Suspense, useEffect, useRef, useState } from "react";

import { liveDemos } from "./demos";
import { items, statusLabel, type ShowcaseItem } from "./items";
import { CageFigure } from "./CageFigure";
import { Signet } from "./Signet";
import "./showcase.css";

/**
 * The public showcase of what is in cage: one section per item with a demo,
 * its effort, the licence it gets once freed, and where it stands. Layout and
 * colours follow www.cismet.de (web-main-website `src/styles/site.css`).
 */

type Theme = "light" | "dark";

const THEME_KEY = "cage-showcase:theme";

function initialTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // storage blocked: fall through to the system's choice
  }
  return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function useTheme() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // not persisted, the toggle still works for this visit
    }
  }, [theme]);
  return [theme, () => setTheme(theme === "light" ? "dark" : "light")] as const;
}

/** one entry per item, a group only once, pointing at its heading */
function navEntries() {
  const seen = new Set<string>();
  const entries: { id: string; label: string }[] = [];
  for (const item of items) {
    if (!item.group) {
      entries.push({ id: item.id, label: item.title });
    } else if (!seen.has(item.group)) {
      seen.add(item.group);
      entries.push({ id: groupId(item.group), label: item.group });
    }
  }
  return entries;
}

function groupId(group: string) {
  return `gruppe-${group.toLowerCase().replace(/[^a-z0-9äöüß]+/g, "-")}`;
}

function GroupHead({ group }: { group: string }) {
  return (
    <div className="group-head" id={groupId(group)}>
      <h2>{group}</h2>
      <div className="draft">Einleitung zur Gruppe folgt.</div>
    </div>
  );
}

function Step() {
  return (
    <div className="step" aria-hidden="true">
      <i />
      <b />
      <i />
    </div>
  );
}

function Bar({ onToggleTheme, theme }: { onToggleTheme: () => void; theme: Theme }) {
  const label = theme === "light" ? "Dunkle Darstellung" : "Helle Darstellung";
  return (
    <header className="bar">
      <a className="home" href="#top" aria-label="Nach oben">
        <Signet />
      </a>
      <nav aria-label="Bausteine">
        <a href="#modell">cage</a>
        {navEntries().map(({ id, label }) => (
          <a key={id} href={`#${id}`}>
            {label}
          </a>
        ))}
        <button className="theme" type="button" onClick={onToggleTheme} aria-label={label} title={label}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <path d="M8 1.6a6.4 6.4 0 0 0 0 12.8z" fill="currentColor" />
          </svg>
        </button>
      </nav>
    </header>
  );
}

function Demo({ item }: { item: ShowcaseItem }) {
  if (item.demo.kind === "screenshots") {
    return (
      <div className="shots">
        {item.demo.images.map((img) => (
          <figure key={img.src}>
            <img src={img.src} alt={img.caption} loading="lazy" />
            <figcaption>{img.caption}</figcaption>
          </figure>
        ))}
      </div>
    );
  }
  const Live = liveDemos[item.id];
  if (Live) return <LiveDemo item={item} Live={Live} />;
  return (
    <div className="demo-slot" data-item={item.id}>
      <span>Live-Demo folgt: {item.demo.note}</span>
    </div>
  );
}

/**
 * Mounts a live demo once its slot comes near the viewport and keeps it from
 * then on, so a page with several maps does not open every WebGL context at
 * load.
 */
function LiveDemo({
  item,
  Live,
}: {
  item: ShowcaseItem;
  Live: NonNullable<(typeof liveDemos)[string]>;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = slot.current;
    if (!el || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: "300px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);

  const placeholder = (
    <div className="demo-slot">
      <span>{item.demo.kind === "live" ? item.demo.note : ""}</span>
    </div>
  );

  return (
    <div ref={slot} data-item={item.id}>
      {near ? <Suspense fallback={placeholder}><Live /></Suspense> : placeholder}
    </div>
  );
}

const days = (n: number) => n.toLocaleString("de-DE");

function Effort({ item }: { item: ShowcaseItem }) {
  if (item.status === "developing") return <dd>steht nach Abschluss fest</dd>;
  if (item.effortDays === undefined) return <dd>folgt</dd>;
  const total = item.effortDays;
  const shares = item.funding ?? [];
  const paid = shares.reduce((sum, s) => sum + s.days, 0);
  const funded = item.status === "freed" ? total : Math.min(paid, total);
  const open = total - funded;
  const by = shares.map((s) => s.by).join(", ");
  return (
    <dd className="effort">
      <span>{days(total)} Personentage</span>
      <span
        className="effort-bar"
        role="progressbar"
        aria-label="davon finanziert"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={funded}
      >
        <span style={{ width: `${(funded / total) * 100}%` }} />
      </span>
      <span className="effort-note">
        {funded === 0
          ? `noch nichts finanziert, ${days(open)} offen`
          : open === 0
            ? "vollständig finanziert"
            : `${days(funded)} finanziert${by ? ` (${by})` : ""}, ${days(open)} offen`}
      </span>
    </dd>
  );
}

function Facts({ item }: { item: ShowcaseItem }) {
  return (
    <dl className="facts">
      <div>
        <dt>Aufwand</dt>
        <Effort item={item} />
      </div>
      <div>
        <dt>Lizenz nach Freigabe</dt>
        <dd>{item.license}</dd>
      </div>
      <div>
        <dt>Stand</dt>
        <dd>{statusLabel[item.status]}</dd>
      </div>
    </dl>
  );
}

function ItemSection({ item }: { item: ShowcaseItem }) {
  return (
    <section className="sec" id={item.id}>
      <Step />
      <header>
        <h3>{item.title}</h3>
      </header>
      <div className="body">
        <p className="lead">{item.lead}</p>
        <Demo item={item} />
        {item.description ? (
          <div className="description">
            {item.description.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        ) : (
          <div className="draft">Beschreibung folgt.</div>
        )}
        <Facts item={item} />
      </div>
    </section>
  );
}

export function Showcase() {
  const [theme, toggleTheme] = useTheme();
  return (
    <>
      <Bar theme={theme} onToggleTheme={toggleTheme} />
      <main id="top">
        <div className="hero">
          <Signet className="hero-signet" />
          <h1>Bausteine für carma</h1>
          <p className="claim">Entwickelt von cismet, freigegeben, sobald ihr Aufwand bezahlt ist</p>
        </div>

        {/* text from www.cismet.de (web-main-website src/texts/de.md, section "cage") */}
        <section className="sec" id="modell">
          <Step />
          <header>
            <h3>cage</h3>
          </header>
          <div className="with-figure">
            <div>
              <p>
                cage (carma Add-ons, Gated Edition) enthält Erweiterungen für carma, die noch nicht Open Source sind.
                Unsere Kunden können sie in ihren Anwendungen nutzen. carma läuft auch ohne sie: Wo ein Modul fehlt,
                greift eine einfachere Lösung oder die Funktion entfällt.
              </p>
              <p>
                Ein Modul bleibt im cage, bis es „befreit“ ist, bis also die Tage ausgeglichen sind, die seine
                Entwicklung gedauert hat. Diese Kosten können sich mehrere Kunden teilen. Ist ein Modul „befreit“,
                wandert es nach carma und wird unter MIT-Lizenz veröffentlicht. Für unsere Kunden ist die Nutzung von
                cage-Modulen kostenlos.
              </p>
              <div className="draft">Ablauf, Kontakt und Konditionen folgen.</div>
            </div>
            <CageFigure />
          </div>
        </section>

        {items.map((item, i) => (
          <Fragment key={item.id}>
            {item.group && item.group !== items[i - 1]?.group && <GroupHead group={item.group} />}
            <ItemSection item={item} />
          </Fragment>
        ))}
      </main>
      <footer className="foot">
        <a href="https://www.cismet.de">cismet GmbH</a>
        <span>·</span>
        <a href="https://github.com/cismet/carma">carma auf GitHub</a>
      </footer>
    </>
  );
}
