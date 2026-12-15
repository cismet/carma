import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleCheck } from "@fortawesome/free-solid-svg-icons";
import { missingText } from "../wizard";
import type { LeerstandFormState } from "../useLeerstandForm";

export const PruefenStep = ({
  form,
  user,
  erfasser,
  goTo,
}: {
  form: LeerstandFormState;
  user: string;
  erfasser?: string | null;
  goTo: (step: number) => void;
}) => (
  <div>
    {form.missing.length > 0 ? (
      <div className="ls-note ls-note-bad ls-missing">
        <div className="ls-missing-title">
          {missingText(form.missing.length)}
        </div>
        {form.missing.map((m) => (
          <button
            key={m.label}
            type="button"
            className="ls-missing-item"
            onClick={() => goTo(m.step)}
          >
            <span>{m.label}</span>
            <span>Schritt {m.step + 1}</span>
          </button>
        ))}
      </div>
    ) : (
      <div className="ls-note ls-note-ok ls-missing">
        <FontAwesomeIcon icon={faCircleCheck} />
        Alle Pflichtangaben sind vollständig.
      </div>
    )}
    <div className="ls-rows">
      {form.rows.map((row) => (
        <div key={row.k} className="ls-row">
          <div className="ls-row-k">{row.k}</div>
          <div className={"ls-row-v" + (row.missing?.length ? " ls-miss" : "")}>
            {row.v}
          </div>
        </div>
      ))}
    </div>
    <div className="ls-wiz-meta">
      {form.editing
        ? `Erfasst von ${
            erfasser ?? "?"
          }. Die letzte Änderung setzt die App beim Speichern: ${user}, heute.`
        : `Erfasser und Zeitstempel setzt die App beim Speichern: ${user}, heute.`}
    </div>
  </div>
);
