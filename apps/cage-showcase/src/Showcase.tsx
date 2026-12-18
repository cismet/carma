import {
  Fragment,
  Suspense,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { Calculator } from "./Calculator";
import { liveDemos } from "./demos";
import {
  groupLabel,
  items,
  statusLabel,
  type ShowcaseItem,
  type Slide,
} from "./items";
import { lang, locale, otherLang, t } from "./i18n";
import { CageFigure } from "./CageFigure";
import { FreedStamp } from "./FreedStamp";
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
      entries.push({ id: groupId(item.group), label: groupLabel(item.group) });
    }
  }
  return entries;
}

/** from the German group name, so the anchor is the same on both pages */
function groupId(group: string) {
  return `gruppe-${group.toLowerCase().replace(/[^a-z0-9äöüß]+/g, "-")}`;
}

function GroupHead({ group }: { group: string }) {
  return (
    <div className="group-head" id={groupId(group)}>
      <h2>{groupLabel(group)}</h2>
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

function Bar({
  onToggleTheme,
  theme,
}: {
  onToggleTheme: () => void;
  theme: Theme;
}) {
  const label =
    theme === "light"
      ? t("Dunkle Darstellung", "Switch to the dark theme")
      : t("Helle Darstellung", "Switch to the light theme");
  // the other language opens at the same place: both pages share their anchors
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const onHash = () => setHash(location.hash);
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  return (
    <header className="bar">
      <a
        className="home"
        href="#top"
        aria-label={t("Nach oben", "Back to top")}
      >
        <Signet />
      </a>
      <nav aria-label={t("Bausteine", "Building blocks")}>
        <a href="#modell">cage</a>
        {navEntries().map(({ id, label }) => (
          <a key={id} href={`#${id}`}>
            {label}
          </a>
        ))}
        <a href="#rechner">{t("Rechner", "Calculator")}</a>
        <a
          className="lang"
          href={`${otherLang.href}${hash}`}
          lang={otherLang.lang}
          hrefLang={otherLang.lang}
        >
          {otherLang.label}
        </a>
        <button
          className="theme"
          type="button"
          onClick={onToggleTheme}
          aria-label={label}
          title={label}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle
              cx="8"
              cy="8"
              r="6.4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
            />
            <path d="M8 1.6a6.4 6.4 0 0 0 0 12.8z" fill="currentColor" />
          </svg>
        </button>
      </nav>
    </header>
  );
}

/**
 * One 16:9 frame showing a slide at a time, with back/next, dots and the
 * caption underneath. The arrow keys work while back or next has focus. A
 * video slide gets its source only when it is shown and pauses when left,
 * so the page does not fetch it up front.
 */
function Carousel({ slides, label }: { slides: Slide[]; label: string }) {
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0]));
  const videos = useRef(new Map<number, HTMLVideoElement>());
  const count = slides.length;

  const go = (next: number) => {
    const i = (next + count) % count;
    setIndex(i);
    setSeen((prev) => (prev.has(i) ? prev : new Set(prev).add(i)));
  };

  useEffect(() => {
    videos.current.forEach((video, i) => {
      if (i === index) {
        void video.play().catch(() => undefined);
      } else {
        video.pause();
      }
    });
  }, [index]);

  const current = slides[index];
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowLeft") go(index - 1);
    if (e.key === "ArrowRight") go(index + 1);
  };

  return (
    <figure
      className="carousel"
      aria-roledescription={t("Karussell", "carousel")}
      aria-label={label}
    >
      <div className="carousel-frame">
        {slides.map((slide, i) => (
          <div
            key={slide.src}
            className="carousel-slide"
            aria-hidden={i !== index}
            data-active={i === index}
          >
            {slide.kind === "image" ? (
              <img src={slide.src} alt={slide.caption} loading="lazy" />
            ) : seen.has(i) ? (
              <video
                ref={(el) => {
                  if (el) videos.current.set(i, el);
                  else videos.current.delete(i);
                }}
                src={slide.src}
                muted
                loop
                playsInline
                controls
                preload="metadata"
              />
            ) : null}
          </div>
        ))}
        <button
          type="button"
          className="carousel-nav carousel-prev"
          aria-label={t("Zurück", "Previous")}
          onClick={() => go(index - 1)}
          onKeyDown={onKey}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button
          type="button"
          className="carousel-nav carousel-next"
          aria-label={t("Weiter", "Next")}
          onClick={() => go(index + 1)}
          onKeyDown={onKey}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
      <figcaption className="carousel-caption">
        <span>{current.caption}</span>
        <span className="carousel-dots">
          {slides.map((slide, i) => (
            <button
              key={slide.src}
              type="button"
              aria-label={`${i + 1} ${t("von", "of")} ${count}: ${
                slide.caption
              }`}
              aria-current={i === index}
              onClick={() => go(i)}
            />
          ))}
        </span>
      </figcaption>
    </figure>
  );
}

/**
 * A muted looping video that loads and plays only while it is in view, so a
 * long page does not pull every video at load.
 */
function ClipVideo({ src, label }: { src: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void video.play().catch(() => undefined);
        } else {
          video.pause();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      aria-label={label}
      muted
      loop
      playsInline
      controls
      preload="none"
    />
  );
}

function Demo({ item }: { item: ShowcaseItem }) {
  if (!item.demo) {
    return null;
  }
  if (item.demo.kind === "carousel") {
    return <Carousel slides={item.demo.slides} label={item.title} />;
  }
  if (item.demo.kind === "clip") {
    return (
      <figure className="clip">
        <div className="clip-frame">
          {item.demo.video ? (
            <ClipVideo src={item.demo.src} label={item.demo.caption} />
          ) : (
            <img src={item.demo.src} alt={item.demo.caption} loading="lazy" />
          )}
          {item.status === "freed" && (
            <FreedStamp
              license={item.license}
              thanks={item.acknowledgement?.stamp}
            />
          )}
        </div>
        <figcaption>{item.demo.caption}</figcaption>
      </figure>
    );
  }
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
      <span>
        {t("Live-Demo folgt", "Live demo to follow")}: {item.demo.note}
      </span>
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
      <span>{item.demo?.kind === "live" ? item.demo.note : ""}</span>
    </div>
  );

  return (
    <div ref={slot} data-item={item.id}>
      {near ? (
        <Suspense fallback={placeholder}>
          <Live />
        </Suspense>
      ) : (
        placeholder
      )}
    </div>
  );
}

const days = (n: number) => n.toLocaleString(locale);

function Effort({ item }: { item: ShowcaseItem }) {
  if (item.effortDays === undefined) {
    return (
      <dd>
        {item.status === "developing"
          ? t("steht nach Abschluss fest", "settled on completion")
          : t("folgt", "to follow")}
      </dd>
    );
  }
  const total = item.effortDays;
  /** still in development or growing in use: the figure is a lower bound */
  const atLeast =
    item.status === "developing" || item.status === "inUse" ? "> " : "";
  const shares = item.funding ?? [];
  const paid = shares.reduce((sum, s) => sum + s.days, 0);
  const funded = item.status === "freed" ? total : Math.min(paid, total);
  const open = total - funded;
  const by = shares.map((s) => s.by).join(", ");
  return (
    <dd className="effort">
      <span>
        {atLeast}
        {days(total)} {t("Personentage", "person-days")}
      </span>
      <span
        className={`effort-bar${item.status === "freed" ? " is-freed" : ""}`}
        role="progressbar"
        aria-label={t("davon finanziert", "funded so far")}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={funded}
      >
        <span style={{ width: `${(funded / total) * 100}%` }} />
      </span>
      <span className="effort-note">
        {funded === 0
          ? t(
              `noch nichts finanziert, ${atLeast}${days(open)} offen`,
              `nothing funded yet, ${atLeast}${days(open)} open`
            )
          : open === 0
          ? `${t("vollständig finanziert", "fully funded")}${
              by ? ` (${by})` : ""
            }`
          : `${days(funded)} ${t("finanziert", "funded")}${
              by ? ` (${by})` : ""
            }, ${atLeast}${days(open)} ${t("offen", "open")}`}
      </span>
    </dd>
  );
}

function Facts({ item }: { item: ShowcaseItem }) {
  return (
    <>
      <dl className="facts">
        <div>
          <dt>{t("Aufwand", "Effort")}</dt>
          <Effort item={item} />
        </div>
        <div>
          <dt>
            {item.status === "freed"
              ? t("Lizenz", "Licence")
              : t("Lizenz nach Freigabe", "Licence once set free")}
          </dt>
          <dd>
            {item.license}
            {item.licenseNote && "*"}
          </dd>
        </div>
        <div>
          <dt>{t("Stand", "Status")}</dt>
          <dd>{statusLabel[item.status]}</dd>
        </div>
      </dl>
      {item.licenseNote && <p className="facts-note">* {item.licenseNote}</p>}
    </>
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
        {item.status === "freed" && item.acknowledgement && (
          <p className="ack">{item.acknowledgement.text}</p>
        )}
        {item.description ? (
          <div className="description">
            {item.description.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        ) : (
          <div className="draft">
            {t("Beschreibung folgt.", "Description to follow.")}
          </div>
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
          <h1>{t("Bausteine für carma", "Building blocks for carma")}</h1>
          <p className="claim">
            {t(
              "Entwickelt von cismet, freigegeben, sobald ihr Aufwand bezahlt ist",
              "Developed by cismet, released once their effort is paid for"
            )}
          </p>
        </div>

        {/* text from www.cismet.de (web-main-website src/texts/de.md and en.md, section "cage") */}
        <section className="sec" id="modell">
          <Step />
          <header>
            <h3>cage</h3>
          </header>
          <div className="with-figure">
            {lang === "en" ? (
              <div>
                <p>
                  cage (carma Add-ons, Gated Edition) holds extensions to carma
                  that are not open source yet. Our customers can use them in
                  their applications. carma runs without them: where a module is
                  missing, a simpler solution takes over or the feature is left
                  out.
                </p>
                <p>
                  A module stays in the cage until it is “set free”, that is,
                  until the days its development took have been settled. Several
                  customers can share that cost. Once a module is “set free”, it
                  moves into carma and is published, as a rule under the MIT
                  licence. Where a different licence applies, the module says
                  so. Our customers can use cage modules free of charge.
                </p>
                <p>
                  Each module below states its effort in person-days and shows
                  how much of it is already funded. Shares can be taken in any
                  amount. Customers with a framework agreement commission their
                  share through it; everyone else receives a quote of their own.
                  Once the open person-days are covered, the module is set free
                  and published under the licence stated.
                </p>
                <p>
                  Contact: Thorsten Hell,{" "}
                  <a href="mailto:thorsten.hell@cismet.de">
                    thorsten.hell@cismet.de
                  </a>
                </p>
              </div>
            ) : (
              <div>
                <p>
                  cage (carma Add-ons, Gated Edition) enthält Erweiterungen für
                  carma, die noch nicht Open Source sind. Unsere Kunden können
                  sie in ihren Anwendungen nutzen. carma läuft auch ohne sie: Wo
                  ein Modul fehlt, greift eine einfachere Lösung oder die
                  Funktion entfällt.
                </p>
                <p>
                  Ein Modul bleibt im cage, bis es „befreit“ ist, bis also die
                  Tage ausgeglichen sind, die seine Entwicklung gedauert hat.
                  Diese Kosten können sich mehrere Kunden teilen. Ist ein Modul
                  „befreit“, wandert es nach carma und wird veröffentlicht, in
                  der Regel unter MIT-Lizenz. Wo eine andere Lizenz gilt, steht
                  das beim Modul. Für unsere Kunden ist die Nutzung von
                  cage-Modulen kostenlos.
                </p>
                <p>
                  Jedes Modul unten nennt seinen Aufwand in Personentagen und
                  zeigt, wie viel davon schon finanziert ist. Anteile können in
                  beliebiger Höhe übernommen werden. Kunden mit
                  Rahmenvereinbarung beauftragen ihren Anteil darüber, alle
                  anderen erhalten ein eigenes Angebot. Sind die offenen
                  Personentage gedeckt, wird das Modul befreit und unter der
                  angegebenen Lizenz veröffentlicht.
                </p>
                <p>
                  Ansprechpartner: Thorsten Hell,{" "}
                  <a href="mailto:thorsten.hell@cismet.de">
                    thorsten.hell@cismet.de
                  </a>
                </p>
              </div>
            )}
            <CageFigure />
          </div>
        </section>

        {items.map((item, i) => (
          <Fragment key={item.id}>
            {item.group && item.group !== items[i - 1]?.group && (
              <GroupHead group={item.group} />
            )}
            <ItemSection item={item} />
          </Fragment>
        ))}

        <section className="sec" id="rechner">
          <Step />
          <header>
            <h3>{t("Rechner", "Calculator")}</h3>
          </header>
          <div className="body">
            <p className="lead">
              {t(
                "Hier könnt ihr unverbindlich kalkulieren, was bis zur Freigabe eines Moduls noch fehlt. Module im cage lassen sich ganz befreien. Module in Entwicklung nehmen nur Anteile an, weil ihr Aufwand erst nach Abschluss feststeht.",
                "Here you can work out, without obligation, what is still missing before a module is set free. Modules in the cage can be set free as a whole. Modules in development only take shares, because their effort is settled only once they are finished."
              )}
            </p>
            <Calculator />
          </div>
        </section>
      </main>
      <footer className="foot">
        <a href="https://www.cismet.de">cismet GmbH</a>
        <span>·</span>
        <a href="https://github.com/cismet/carma">
          {t("carma auf GitHub", "carma on GitHub")}
        </a>
      </footer>
    </>
  );
}
