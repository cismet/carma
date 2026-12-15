import { Fragment } from "react";
import {
  Chips,
  Field,
  Label,
  OptionList,
  TextField,
} from "../../components/formPieces";
import { AUFZUG_FIELDS, SHOW_EXACT_FLAECHE, lookupOptions } from "../draft";
import type { LeerstandFormState } from "../useLeerstandForm";

const GeschosseStepper = ({
  value,
  onChange,
}: {
  value?: number;
  onChange: (value: number | undefined) => void;
}) => (
  <div className="ls-stepper">
    <button
      type="button"
      className="ls-btn ls-act"
      aria-label="Ein Geschoss weniger"
      onClick={() => onChange(Math.max(1, (value ?? 1) - 1))}
    >
      −
    </button>
    <input
      className="ls-stepper-val"
      inputMode="numeric"
      aria-label="Anzahl Geschosse"
      placeholder="–"
      value={value ?? ""}
      onChange={(e) => {
        const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
        onChange(isNaN(n) || n < 1 ? undefined : n);
      }}
      onFocus={(e) => e.target.select()}
    />
    <button
      type="button"
      className="ls-btn ls-act"
      aria-label="Ein Geschoss mehr"
      onClick={() => onChange((value ?? 0) + 1)}
    >
      +
    </button>
  </div>
);

export const ObjektStep = ({ form }: { form: LeerstandFormState }) => {
  const { draft, set, bind, d, lookups, address } = form;
  const storeys = form.building?.geschosseOberirdisch ?? undefined;
  const vorhanden = lookupOptions(lookups.vorhanden);

  const adresseHelp = address.searching ? (
    "Adresse wird gesucht …"
  ) : address.suggested === undefined ? (
    `${
      form.location.failed
        ? "Die Adresse konnte nicht geladen werden."
        : "Es wurde keine Adresse gefunden."
    } Bitte geben Sie eine von Hand ein.`
  ) : address.choices.length > 1 ? (
    "Mehrere Adressen am Standort, bitte auswählen:"
  ) : address.isSuggestion ? (
    "Aus dem Standort ermittelt"
  ) : (
    <>
      Adresse am Standort: {address.suggested}{" "}
      <button
        type="button"
        className="ls-help-link"
        onClick={() => set("adresse", undefined)}
      >
        übernehmen
      </button>
    </>
  );

  return (
    <div className="ls-form">
      <Field full>
        <Label required>Größe der Fläche in m²</Label>
        <Chips
          grid
          options={lookupOptions(lookups.flaeche)}
          value={draft.flaecheId}
          onChange={form.setFlaecheId}
        />
      </Field>

      {SHOW_EXACT_FLAECHE && (
        <TextField
          id="ls-flaeche"
          label="Genaue Größe in m²"
          short
          inputMode="decimal"
          {...bind("flaeche")}
        />
      )}

      <Field>
        <Label htmlFor="ls-kaltmiete">Nettokaltmiete in € pro Monat</Label>
        <div className="ls-inp-unit ls-inp-short">
          <input
            id="ls-kaltmiete"
            className={"ls-inp" + (d.kaltmieteInvalid ? " ls-inp-bad" : "")}
            inputMode="decimal"
            placeholder="optional"
            value={draft.kaltmiete}
            onChange={(e) => set("kaltmiete", e.target.value)}
          />
        </div>
        <div className={"ls-help" + (d.kaltmieteInvalid ? " ls-help-bad" : "")}>
          {d.kaltmieteInvalid ? (
            "Keine gültige Zahl"
          ) : (
            <>
              Pro m²: <b>{d.proQmText ?? "–"}</b>
            </>
          )}
        </div>
      </Field>

      <Field>
        <Label required>Anzahl Geschosse (Ladenfläche)</Label>
        <GeschosseStepper
          value={draft.geschosse}
          onChange={(v) => set("geschosse", v)}
        />
        {storeys != null && (
          <div className="ls-help">
            Vorschlag aus ALKIS: {storeys} oberirdische{" "}
            {storeys === 1 ? "Geschoss" : "Geschosse"} des Gebäudes.
          </div>
        )}
      </Field>

      {d.multiStorey && (
        <Field full>
          <div className="ls-cond ls-cond-rows">
            <div className="ls-cond-note">
              Weil die Ladenfläche über mehr als ein Geschoss geht, brauchen wir
              noch drei Angaben.
            </div>
            {AUFZUG_FIELDS.map(([key, label]) => (
              <Fragment key={key}>
                <div className="ls-cond-title">{label}</div>
                <Chips
                  seg
                  options={vorhanden}
                  value={draft[key]}
                  onChange={(v) => set(key, v)}
                />
              </Fragment>
            ))}
          </div>
        </Field>
      )}

      <Field full>
        <Label required>Vorherige Nutzungsart</Label>
        <OptionList
          options={lookupOptions(lookups.nutzungsart)}
          value={draft.vorherige_nutzungsart}
          onChange={(v) => set("vorherige_nutzungsart", v)}
        />
      </Field>

      <TextField
        id="ls-vornutzung"
        label="Vorherige Nutzung (Name/Firma)"
        {...bind("vorherige_nutzung")}
      />

      <Field>
        <Label htmlFor="ls-adresse">Adresse</Label>
        <input
          id="ls-adresse"
          className="ls-inp"
          placeholder={
            address.searching ? "wird gesucht …" : "Straße und Hausnummer"
          }
          value={address.value}
          onChange={(e) => set("adresse", e.target.value)}
        />
        <div className="ls-help">{adresseHelp}</div>
        {address.choices.length > 1 && (
          <div className="ls-addr-chips">
            {address.choices.map((a) => (
              <button
                key={a}
                type="button"
                className="ls-chip ls-chip-sm"
                aria-pressed={address.value.trim() === a}
                onClick={() =>
                  set("adresse", a === address.suggested ? undefined : a)
                }
              >
                {a}
              </button>
            ))}
          </div>
        )}
      </Field>

      <TextField
        id="ls-zusatz"
        label="Zusätzliche Adressangabe"
        full
        placeholder="z. B. 1. OG im Einkaufszentrum, links"
        {...bind("zus_adressangabe")}
      />
    </div>
  );
};
