import { useEffect, useRef } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUpFromBracket,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { SaveErrorNote } from "./parts";
import { closeLabel, type WizardShellProps } from "./wizard";

/** one step per screen with back/next buttons */
export const MobileWizard = ({
  title,
  editing,
  sections,
  missing,
  saving,
  progress,
  saveError,
  confirm,
  onCancel,
  onSave,
  step,
  setStep,
}: WizardShellProps & { step: number; setStep: (step: number) => void }) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const last = step === sections.length - 1;
  const current = sections[step];

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step]);

  return (
    <div className="ls-wiz-backdrop">
      <div
        className="ls-wiz"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="ls-wiz-hd">
          <div className="ls-wiz-hd-top">
            <button
              type="button"
              className="ls-wiz-x"
              onClick={onCancel}
              disabled={saving}
              aria-label={closeLabel(editing)}
            >
              <FontAwesomeIcon icon={faXmark} />
            </button>
            <span className="ls-wiz-step">
              Schritt {step + 1} von {sections.length}
            </span>
            <span style={{ width: 40 }} />
          </div>
          <nav className="ls-wiz-bars" aria-label="Schritte">
            {sections.map((s, i) => (
              <button
                key={s.key}
                type="button"
                className={i <= step ? "ls-on" : undefined}
                aria-current={i === step ? "step" : undefined}
                aria-label={`Schritt ${i + 1}: ${s.title}`}
                onClick={() => setStep(i)}
                disabled={saving}
              />
            ))}
          </nav>
          <h2 className="ls-wiz-title">{current.title}</h2>
          <div className="ls-wiz-hint">{current.hint}</div>
        </div>

        <div className="ls-wiz-body" ref={bodyRef}>
          {current.content}
        </div>

        {saving && progress && (
          <div className="ls-wiz-status">
            <div className="ls-note ls-note-info">
              <FontAwesomeIcon icon={faArrowUpFromBracket} />
              {progress}
            </div>
          </div>
        )}
        {saveError && !saving && (
          <div className="ls-wiz-status">
            <SaveErrorNote error={saveError} />
          </div>
        )}

        <div className="ls-wiz-foot">
          <button
            type="button"
            className="ls-btn ls-sec"
            onClick={() => (step === 0 ? onCancel() : setStep(step - 1))}
            disabled={saving}
          >
            {step === 0 ? "Abbrechen" : "Zurück"}
          </button>
          <button
            type="button"
            className="ls-btn ls-pri"
            onClick={() => (last ? onSave() : setStep(step + 1))}
            disabled={saving || (last && missing.length > 0)}
          >
            {!last
              ? "Weiter"
              : missing.length > 0
              ? "Erst Pflichtangaben"
              : saving
              ? "Speichert …"
              : "Speichern"}
          </button>
        </div>

        {confirm}
      </div>
    </div>
  );
};
