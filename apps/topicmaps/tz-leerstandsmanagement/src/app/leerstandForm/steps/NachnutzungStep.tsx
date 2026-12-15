import {
  Chips,
  CondText,
  DatumField,
  Field,
  Label,
  OptionList,
  TextField,
} from "../../components/formPieces";
import {
  ANLASS_OPTIONS,
  FOERDERUNG_OPTIONS,
  MIETVERTRAG_OPTIONS,
  ZWISCHENNUTZUNGSART_OPTIONS,
  lookupOptions,
} from "../draft";
import type { LeerstandFormState } from "../useLeerstandForm";

export const NachnutzungStep = ({
  form,
  user,
}: {
  form: LeerstandFormState;
  user: string;
}) => {
  const { draft, set, bind, d, lookups } = form;

  return (
    <div className="ls-form">
      <Field full>
        <Label required>Status</Label>
        <Chips
          seg
          options={ANLASS_OPTIONS}
          value={draft.nachnutzungAnlass}
          onChange={(v) => set("nachnutzungAnlass", v)}
        />
      </Field>

      {d.umgewidmet && (
        <>
          <TextField
            id="ls-nn-name"
            label={
              d.vermietet ? "Neue Nutzung (Name/Firma)" : "Zwischennutzende*r"
            }
            required
            {...bind("nachnutzungName")}
          />

          <DatumField
            label="Mietvertrag bis"
            options={MIETVERTRAG_OPTIONS}
            modus={draft.mietvertragModus}
            monat={draft.mietvertragMonat}
            onModus={(v) => set("mietvertragModus", v)}
            onMonat={(v) => set("mietvertragMonat", v)}
          />

          <Field full>
            <Label required>
              {d.vermietet ? "Nutzungsart" : "Zwischennutzungsart"}
            </Label>
            {d.vermietet ? (
              <OptionList
                options={lookupOptions(lookups.nutzungsart)}
                value={draft.nachnutzungsart}
                onChange={(v) => set("nachnutzungsart", v)}
              />
            ) : (
              <OptionList
                options={ZWISCHENNUTZUNGSART_OPTIONS}
                value={draft.zwischennutzungsart}
                onChange={(v) => set("zwischennutzungsart", v)}
              />
            )}
          </Field>

          <Field full>
            <Label required>Förderung</Label>
            <Chips
              seg
              options={FOERDERUNG_OPTIONS}
              value={draft.foerderung}
              onChange={(v) => set("foerderung", v)}
            />
            {d.gefoerdert && (
              <CondText
                id="ls-foerderprojekt"
                label="Über Förderprojekt"
                placeholder="Name des Förderprojekts"
                {...bind("foerderprojekt")}
              />
            )}
          </Field>

          <TextField
            id="ls-nn-hinweise"
            label="Sonstige Hinweise zur Nachnutzung"
            full
            area
            {...bind("nachnutzungHinweise")}
          >
            <div className="ls-wiz-meta">
              Erfasser und Datum der Nachnutzung setzt die App beim Speichern:{" "}
              {user}, heute.
            </div>
          </TextField>
        </>
      )}
    </div>
  );
};
