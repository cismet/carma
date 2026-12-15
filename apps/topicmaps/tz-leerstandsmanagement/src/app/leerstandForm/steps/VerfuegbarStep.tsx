import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUpRightFromSquare,
  faLink,
} from "@fortawesome/free-solid-svg-icons";
import {
  Chips,
  CondText,
  DatumField,
  Field,
  Label,
  OptionList,
  TextField,
} from "../../components/formPieces";
import { QUELLE_OPTIONS } from "../../helper/lookups";
import { DATUM_OPTIONS, asOptions, lookupOptions } from "../draft";
import type { LeerstandFormState } from "../useLeerstandForm";

export const VerfuegbarStep = ({ form }: { form: LeerstandFormState }) => {
  const { draft, set, bind, d, lookups } = form;
  const showLinkError =
    (d.linkInvalid && form.linkBlurred) || d.linkUnreachable;

  return (
    <div className="ls-form">
      <Field full>
        <Label required>Für Gastronomie interessant?</Label>
        <Chips
          seg
          options={lookupOptions(lookups.gastronomie)}
          value={draft.gastronomie}
          onChange={(v) => set("gastronomie", v)}
        />
        {d.gastronomieJa && (
          <CondText
            id="ls-begruendung"
            label="Begründung"
            area
            placeholder="Warum eignet sich die Fläche für Gastronomie?"
            {...bind("gastronomie_begruendung")}
          />
        )}
      </Field>

      <DatumField
        label="Leerstand seit"
        options={DATUM_OPTIONS}
        modus={draft.leerstandSeitModus}
        monat={draft.leerstandSeitMonat}
        onModus={(v) => set("leerstandSeitModus", v)}
        onMonat={(v) => set("leerstandSeitMonat", v)}
        noFuture
      />

      <DatumField
        label="Verfügbar seit/ab"
        options={DATUM_OPTIONS}
        modus={draft.verfuegbarModus}
        monat={draft.verfuegbarMonat}
        onModus={(v) => set("verfuegbarModus", v)}
        onMonat={(v) => set("verfuegbarMonat", v)}
      />

      <Field full>
        <Label required>Quelle</Label>
        <OptionList
          options={asOptions(QUELLE_OPTIONS)}
          value={draft.quelle}
          onChange={(v) => set("quelle", v)}
        />
      </Field>

      <Field full>
        <Label htmlFor="ls-link">Link</Label>
        <div className="ls-inp-wrap">
          <FontAwesomeIcon icon={faLink} className="ls-inp-lead" />
          <input
            id="ls-link"
            className={"ls-inp" + (showLinkError ? " ls-inp-bad" : "")}
            type="url"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="optional"
            aria-invalid={showLinkError}
            aria-describedby={showLinkError ? "ls-link-help" : undefined}
            value={draft.link}
            onChange={(e) => set("link", e.target.value)}
            onBlur={() => {
              form.setLinkBlurred(true);
              if (d.link) set("link", d.link);
            }}
          />
          {d.link && !d.linkUnreachable && (
            <a
              className="ls-inp-trail"
              href={d.link}
              target="_blank"
              rel="noreferrer"
              title="Link in neuem Tab öffnen"
            >
              öffnen
              <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
            </a>
          )}
        </div>
        {showLinkError && (
          <div id="ls-link-help" className="ls-help ls-help-bad">
            Der eingegebene Link ist nicht gültig
          </div>
        )}
      </Field>

      <TextField
        id="ls-ausstattung"
        label="Ausstattung"
        area
        {...bind("ausstattung")}
      />

      <TextField
        id="ls-hinweise"
        label="Sonstige Hinweise"
        area
        {...bind("sonstige_hinweise")}
      />
    </div>
  );
};
