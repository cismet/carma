import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { items } from "./items";
import { renderShareCard, type ShareCard } from "./shareCard";

/**
 * The calculator at the end of the page: what is still open until a module is
 * freed, worked out from a selection or from a budget, in person-days only
 * (day rates differ per customer and are not published). The figures come
 * from `items`; tools cismet only uses itself (`inUse`) and modules already
 * freed are left out. A module still in development can only take a share:
 * its effort is a lower bound until it is finished, so it cannot be freed yet.
 */

type Module = {
  id: string;
  title: string;
  group?: string;
  days: number;
  paid: number;
};

const candidates = items.filter(
  (item) =>
    item.effortDays !== undefined &&
    item.status !== "inUse" &&
    item.status !== "freed"
);

const toModule = (item: (typeof items)[number]): Module => ({
  id: item.id,
  title: item.title,
  group: item.group,
  days: item.effortDays ?? 0,
  paid: (item.funding ?? []).reduce((sum, s) => sum + s.days, 0),
});

/** modules that can be freed as a whole */
const caged = candidates.filter((i) => i.status !== "developing").map(toModule);
/** modules in development, open for shares only */
const developing = candidates
  .filter((i) => i.status === "developing")
  .map(toModule);

const open = (m: Module) => Math.max(0, m.days - m.paid);
const num = (n: number) =>
  n.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const pt = (n: number) => `${num(n)} PT`;
/** "A", "A und B", "A, B und C" */
const listDe = (xs: string[]) =>
  xs.length < 2
    ? xs.join("")
    : `${xs.slice(0, -1).join(", ")} und ${xs[xs.length - 1]}`;
const half = (n: number) => Math.round(n * 2) / 2;
const EPS = 1e-9;

function FundingBar({
  paid,
  mine = 0,
  total,
  big,
}: {
  paid: number;
  mine?: number;
  total: number;
  big?: boolean;
}) {
  const pct = (x: number) => `${total > 0 ? (x / total) * 100 : 0}%`;
  return (
    <span className={big ? "calc-bar big" : "calc-bar"} aria-hidden="true">
      <span className="paid" style={{ width: pct(paid) }} />
      <span className="mine" style={{ width: pct(mine) }} />
    </span>
  );
}

function ModuleName({ m, note }: { m: Module; note?: string }) {
  return (
    <span className="calc-name">
      {m.title}
      {m.group && <small>{m.group}</small>}
      {note && <small>{note}</small>}
    </span>
  );
}

function Legend({ mine }: { mine?: string }) {
  return (
    <p className="calc-legend">
      <span>
        <i className="paid" />
        bereits finanziert
      </span>
      {mine && (
        <span>
          <i className="mine" />
          {mine}
        </span>
      )}
      <span>
        <i />
        offen
      </span>
    </p>
  );
}

const CONTACT = "thorsten.hell@cismet.de";

/**
 * The checkout: a modal with the visitor's figures as a picture to copy or
 * save, so they can pass it on in whatever way suits them and the static page
 * needs no server.
 */
function Share({ card, disabled }: { card: ShareCard; disabled?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [png, setPng] = useState<{ blob: Blob; url: string } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(
    () => () => {
      if (png) URL.revokeObjectURL(png.url);
    },
    [png]
  );
  // a click on the backdrop lands on the dialog itself and closes it
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === el) el.close();
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, []);

  const open = () => {
    setMsg("");
    setPng(null);
    dialog.current?.showModal();
    renderShareCard(card).then(
      (blob) => setPng({ blob, url: URL.createObjectURL(blob) }),
      () => setMsg("Das Bild ließ sich in diesem Browser nicht erzeugen.")
    );
  };
  const copy = async () => {
    if (!png) return;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": png.blob }),
      ]);
      setMsg("Das Bild ist in der Zwischenablage.");
    } catch {
      setMsg(
        "Kopieren geht in diesem Browser nicht, bitte das Bild speichern."
      );
    }
  };
  const close = () => dialog.current?.close();
  const file = `cage-rechner-${new Date().toISOString().slice(0, 10)}.png`;

  return (
    <div className="calc-out">
      <button
        type="button"
        className="calc-btn"
        disabled={disabled}
        onClick={open}
      >
        Ergebnis als Bild
      </button>
      <p className="calc-note">
        Fasst eure Rechnung als Bild zusammen, zum Kopieren oder Speichern.
        Verbindlich wird erst ein Angebot oder ein Auftrag.
      </p>
      <dialog
        ref={dialog}
        className="calc-dialog"
        aria-labelledby="calc-dialog-title"
      >
        <div className="calc-dialog-body">
          <h4 id="calc-dialog-title">Euer Ergebnis als Bild</h4>
          <div className="calc-dialog-preview">
            {png ? (
              <img src={png.url} alt="Zusammenfassung der Rechnung" />
            ) : (
              <span className="calc-note">Bild wird erstellt …</span>
            )}
          </div>
          <div className="calc-dialog-actions">
            <button
              type="button"
              className="calc-btn"
              disabled={!png}
              onClick={() => void copy()}
            >
              Bild kopieren
            </button>
            {png ? (
              <a className="calc-btn" href={png.url} download={file}>
                Bild speichern
              </a>
            ) : (
              <button type="button" className="calc-btn" disabled>
                Bild speichern
              </button>
            )}
            <button type="button" className="calc-btn quiet" onClick={close}>
              Schließen
            </button>
          </div>
          <p className="calc-dialog-msg" aria-live="polite">
            {msg}
          </p>
          <p className="calc-note">
            Schickt das Bild an Thorsten Hell,{" "}
            <a href={`mailto:${CONTACT}`}>{CONTACT}</a>, oder teilt es im
            eigenen Team.
          </p>
        </div>
      </dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ Auswahl */

function Selection() {
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  /** shares for modules in development, in person-days */
  const [shares, setShares] = useState<Record<string, number>>({});
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const chosen = caged.filter((m) => picked.has(m.id));
  const total = chosen.reduce((s, m) => s + m.days, 0);
  const paid = chosen.reduce((s, m) => s + m.paid, 0);
  const rest = total - paid;
  const withShare = developing.filter((m) => (shares[m.id] ?? 0) > EPS);
  const shareSum = withShare.reduce((s, m) => s + (shares[m.id] ?? 0), 0);
  return (
    <div className="calc-grid">
      <div className="calc-list">
        <h4 className="calc-group">Im cage: lassen sich ganz befreien</h4>
        {caged.map((m) => (
          <label
            key={m.id}
            className={picked.has(m.id) ? "calc-row" : "calc-row dim"}
          >
            <input
              type="checkbox"
              checked={picked.has(m.id)}
              onChange={() => toggle(m.id)}
            />
            <ModuleName m={m} />
            <span className="calc-days">
              {m.paid > 0
                ? `${num(open(m))} von ${pt(m.days)} offen`
                : pt(m.days)}
            </span>
            <FundingBar paid={m.paid} total={m.days} />
          </label>
        ))}
        {developing.length > 0 && (
          <>
            <h4 className="calc-group">In Entwicklung: nur Anteile möglich</h4>
            <p className="calc-note">
              Der Aufwand steht erst fest, wenn das Modul fertig ist. Bis dahin
              sammelt es Anteile, befreit wird es danach.
            </p>
            {developing.map((m) => (
              <div key={m.id} className="calc-row">
                <span />
                <ModuleName m={m} note={`bisher mindestens ${pt(m.days)}`} />
                <label className="calc-share">
                  <span>Anteil in PT</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={shares[m.id] ?? 0}
                    onChange={(e) => {
                      const v = half(Math.max(0, Number(e.target.value) || 0));
                      setShares((prev) => ({ ...prev, [m.id]: v }));
                    }}
                  />
                </label>
              </div>
            ))}
          </>
        )}
      </div>
      <div className="calc-sum" aria-live="polite">
        <div>
          <div className="calc-k">zur Freigabe noch offen</div>
          <div className="calc-v">
            {num(rest)} <small>Personentage</small>
          </div>
        </div>
        <FundingBar paid={paid} total={total} big />
        <Legend />
        <dl>
          <dt>Aufwand der gewählten Module</dt>
          <dd>{pt(total)}</dd>
          <dt>bereits finanziert</dt>
          <dd>{pt(paid)}</dd>
          <dt>Anteile an Modulen in Entwicklung</dt>
          <dd>{pt(shareSum)}</dd>
          <dt>zusammen</dt>
          <dd>
            <strong>{pt(rest + shareSum)}</strong>
          </dd>
        </dl>
        <Share
          disabled={chosen.length === 0 && withShare.length === 0}
          card={{
            key:
              chosen.length > 0
                ? "zur Freigabe noch offen"
                : "Anteile an Modulen in Entwicklung",
            value: num(chosen.length > 0 ? rest : shareSum),
            unit: "Personentage",
            sub:
              chosen.length > 0 && withShare.length > 0
                ? `dazu ${pt(shareSum)} Anteile an Modulen in Entwicklung`
                : undefined,
            mine: "mit dieser Auswahl",
            sections: [
              {
                heading: "Module im cage, ganz zu befreien",
                rows: chosen.map((m) => ({
                  title: m.title,
                  group: m.group,
                  value:
                    m.paid > 0
                      ? `${num(open(m))} von ${pt(m.days)} offen`
                      : pt(m.days),
                  bar: { paid: m.paid, mine: open(m), total: m.days },
                })),
              },
              {
                heading: "Anteile an Modulen in Entwicklung",
                rows: withShare.map((m) => ({
                  title: m.title,
                  group: `Aufwand mindestens ${pt(m.days)}`,
                  value: pt(shares[m.id] ?? 0),
                })),
              },
            ],
            totals: [
              ["Aufwand der gewählten Module", pt(total)],
              ["bereits finanziert", pt(paid)],
              ["Anteile an Modulen in Entwicklung", pt(shareSum)],
              ["zusammen", pt(rest + shareSum)],
            ],
          }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- Budget */

type Order = "small" | "page";

function Budget() {
  const [budget, setBudget] = useState(20);
  const [order, setOrder] = useState<Order>("small");
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(caged.map((m) => m.id))
  );
  const max = Math.ceil(caged.reduce((s, m) => s + open(m), 0));

  const pool =
    order === "small" ? [...caged].sort((x, y) => open(x) - open(y)) : caged;
  let left = budget;
  const take = new Map<string, number>();
  for (const m of pool) {
    const t = picked.has(m.id) ? Math.min(left, open(m)) : 0;
    take.set(m.id, t);
    left -= t;
  }
  const isFree = (m: Module) =>
    picked.has(m.id) && (take.get(m.id) ?? 0) >= open(m) - EPS;
  const freed = pool.filter(isFree);
  const partial = pool.find(
    (m) => picked.has(m.id) && (take.get(m.id) ?? 0) > EPS && !isFree(m)
  );
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="calc-grid">
      <div>
        <div className="calc-controls">
          <label className="calc-field">
            <span>Euer Budget in Personentagen</span>
            <input
              type="number"
              min={0}
              step={0.5}
              value={budget}
              onChange={(e) =>
                setBudget(half(Math.max(0, Number(e.target.value) || 0)))
              }
            />
          </label>
          <Segmented
            label="Reihenfolge"
            value={order}
            options={[
              ["small", "kleinste Reste zuerst"],
              ["page", "wie auf der Seite"],
            ]}
            onChange={setOrder}
          />
        </div>
        <input
          className="calc-range"
          type="range"
          min={0}
          max={max}
          step={0.5}
          value={Math.min(budget, max)}
          onChange={(e) => setBudget(Number(e.target.value))}
          aria-label="Budget"
        />
        <div className="calc-list">
          {pool.map((m) => {
            const t = take.get(m.id) ?? 0;
            return (
              <label
                key={m.id}
                className={picked.has(m.id) ? "calc-row" : "calc-row dim"}
              >
                <input
                  type="checkbox"
                  checked={picked.has(m.id)}
                  onChange={() => toggle(m.id)}
                />
                <ModuleName m={m} />
                <span className="calc-days">
                  {isFree(m) ? (
                    <strong>frei</strong>
                  ) : t > EPS ? (
                    `${num(t)} von ${num(open(m))}`
                  ) : (
                    `${num(open(m))} offen`
                  )}
                </span>
                <FundingBar paid={m.paid} mine={t} total={m.days} />
              </label>
            );
          })}
          {developing.length > 0 && (
            <p className="calc-note">
              {listDe(developing.map((m) => m.title))}{" "}
              {developing.length === 1 ? "ist" : "sind"} noch in Entwicklung und{" "}
              {developing.length === 1 ? "nimmt" : "nehmen"} nur Anteile an. Was
              vom Budget übrig bleibt, kann dorthin gehen.
            </p>
          )}
        </div>
      </div>
      <div className="calc-sum" aria-live="polite">
        <div>
          <div className="calc-k">damit frei</div>
          <div className="calc-v">
            {freed.length}{" "}
            <small>{freed.length === 1 ? "Modul" : "Module"}</small>
          </div>
        </div>
        <p className="calc-chips">
          {freed.length > 0 ? (
            freed.map((m) => <span key={m.id}>{m.title}</span>)
          ) : (
            <em>Das Budget reicht noch für kein ganzes Modul.</em>
          )}
        </p>
        <dl>
          <dt>eingesetzt</dt>
          <dd>{pt(budget - left)}</dd>
          <dt>angefangen</dt>
          <dd>
            {partial
              ? `${partial.title}, es fehlen ${pt(
                  open(partial) - (take.get(partial.id) ?? 0)
                )}`
              : "–"}
          </dd>
          <dt>übrig, etwa als Anteil an Modulen in Entwicklung</dt>
          <dd>{pt(left)}</dd>
        </dl>
        <p className="calc-note">
          Ein angefangenes Modul bleibt im cage, bis der Rest gedeckt ist. Der
          Anteil zählt aber schon.
        </p>
        <Share
          disabled={budget < EPS}
          card={{
            key: "damit frei",
            value: String(freed.length),
            unit: freed.length === 1 ? "Modul" : "Module",
            sub: `mit einem Budget von ${pt(budget)}`,
            mine: "aus dem Budget",
            sections: [
              {
                heading: "Module im cage",
                rows: pool
                  .filter((m) => (take.get(m.id) ?? 0) > EPS)
                  .map((m) => {
                    const t = take.get(m.id) ?? 0;
                    return {
                      title: m.title,
                      group: m.group,
                      value: isFree(m)
                        ? "frei"
                        : `${num(t)} von ${pt(open(m))}`,
                      strong: isFree(m),
                      bar: { paid: m.paid, mine: t, total: m.days },
                    };
                  }),
              },
            ],
            totals: [
              ["eingesetzt", pt(budget - left)],
              [
                "angefangen",
                partial
                  ? `${partial.title}, es fehlen ${pt(
                      open(partial) - (take.get(partial.id) ?? 0)
                    )}`
                  : "–",
              ],
              ["übrig, etwa als Anteil an Modulen in Entwicklung", pt(left)],
            ],
          }}
        />
      </div>
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="calc-field">
      <span>{label}</span>
      <span className="calc-seg" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => onChange(v)}
          >
            {text}
          </button>
        ))}
      </span>
    </div>
  );
}

/* --------------------------------------------------------------------- Tabs */

const TABS = [
  {
    id: "auswahl",
    label: "Auswahl",
    hint: "Module ankreuzen und sehen, was bis zur Freigabe noch offen ist.",
    Panel: Selection,
  },
  {
    id: "budget",
    label: "Budget",
    hint: "Vom eigenen Budget ausgehen und sehen, welche Module es befreit.",
    Panel: Budget,
  },
] as const;

export function Calculator() {
  const [active, setActive] = useState(0);
  const tab = TABS[active];
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next =
      (active + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    setActive(next);
    document.getElementById(`calc-tab-${TABS[next].id}`)?.focus();
  };
  return (
    <div className="calc">
      <div className="calc-tabs" role="tablist">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            id={`calc-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-controls={`calc-panel-${t.id}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={onKey}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        className="calc-panel"
        role="tabpanel"
        id={`calc-panel-${tab.id}`}
        aria-labelledby={`calc-tab-${tab.id}`}
      >
        <p className="calc-hint">{tab.hint}</p>
        <tab.Panel />
      </div>
    </div>
  );
}
