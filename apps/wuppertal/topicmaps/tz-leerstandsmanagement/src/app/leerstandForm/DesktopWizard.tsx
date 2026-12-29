import { useEffect, useRef, useState } from "react";
import { Modal } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUpFromBracket,
  faCheck,
  faCircleExclamation,
  faLocationDot,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { SaveErrorNote } from "./parts";
import {
  closeLabel,
  missingText,
  scrollToSection,
  sectionId,
  type WizardShellProps,
} from "./wizard";

/** index of the section at the top of the scroll area, the last one at the bottom */
const useActiveSection = (count: number) => {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const onScroll = () => {
      const top = el.getBoundingClientRect().top + 80;
      let current = 0;
      // only the wizard sections, the photo cards inside are sections too
      el.querySelectorAll(":scope > section").forEach((s, i) => {
        if (s.getBoundingClientRect().top <= top) current = i;
      });
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
        current = count - 1;
      }
      setActive(current);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [count]);
  return { bodyRef, active };
};

/** all sections in one scrolling modal with a section nav */
export const DesktopWizard = ({
  title,
  subtitle,
  editing,
  sections,
  missing,
  saving,
  progress,
  saveError,
  confirm,
  onCancel,
  onSave,
}: WizardShellProps & { subtitle: string }) => {
  const { bodyRef, active } = useActiveSection(sections.length);

  return (
    <Modal
      show
      centered
      onHide={onCancel}
      backdrop="static"
      keyboard={!saving}
      enforceFocus={false}
      className="ls-wizc"
      backdropClassName="ls-wizc-backdrop"
      dialogClassName="ls-wizc-dialog"
      aria-label={title}
    >
      <header className="ls-wizc-hd">
        <div className="ls-wizc-titles">
          <div className="ls-wizc-title">{title}</div>
          <div className="ls-wizc-sub">
            <FontAwesomeIcon icon={faLocationDot} />
            <span>{subtitle}</span>
          </div>
        </div>
        <button
          type="button"
          className="ls-wizc-x"
          onClick={onCancel}
          disabled={saving}
          aria-label={closeLabel(editing)}
        >
          <FontAwesomeIcon icon={faXmark} />
        </button>
      </header>

      <div className="ls-wizc-steps">
        <nav className="ls-wiz-bars" aria-label="Schritte">
          {sections.map((s, i) => (
            <button
              key={s.key}
              type="button"
              className={i <= active ? "ls-on" : undefined}
              aria-current={i === active ? "step" : undefined}
              aria-label={`Schritt ${i + 1}: ${s.title}`}
              onClick={() => scrollToSection(i)}
            />
          ))}
        </nav>
      </div>

      <div className="ls-wizc-wrap">
        <nav className="ls-wizc-nav" aria-label="Abschnitte">
          {sections.map((s, i) => {
            const n = missing.filter((m) => m.step === i).length;
            const done =
              i === sections.length - 1 ? missing.length === 0 : n === 0;
            return (
              <button
                key={s.key}
                type="button"
                className={i === active ? "ls-on" : undefined}
                aria-current={i === active ? "step" : undefined}
                onClick={() => scrollToSection(i)}
              >
                <span>{s.title}</span>
                {done ? (
                  <FontAwesomeIcon
                    icon={faCheck}
                    className="ls-wizc-ok"
                    aria-label="vollständig"
                  />
                ) : (
                  n > 0 && (
                    <span
                      className="ls-wizc-n"
                      aria-label={`${n} Pflichtangaben fehlen`}
                    >
                      {n}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </nav>

        <div className="ls-wizc-scroll" ref={bodyRef}>
          {sections.map((s, i) => (
            <section key={s.key} id={sectionId(i)} className="ls-wizc-sec">
              <h3>{s.title}</h3>
              <div className="ls-wizc-hint">{s.hint}</div>
              {s.content}
            </section>
          ))}
        </div>
      </div>

      {saveError && !saving && (
        <div className="ls-wizc-alert">
          <SaveErrorNote error={saveError} />
        </div>
      )}

      <footer className="ls-wizc-ft">
        {saving ? (
          <span className="ls-wizc-status ls-wizc-status-busy">
            <FontAwesomeIcon icon={faArrowUpFromBracket} />
            {progress ?? "Speichert …"}
          </span>
        ) : missing.length > 0 ? (
          <button
            type="button"
            className="ls-wizc-status ls-wizc-status-bad"
            onClick={() => scrollToSection(missing[0].step)}
          >
            <FontAwesomeIcon icon={faCircleExclamation} />
            {missingText(missing.length)}
          </button>
        ) : (
          <span className="ls-wizc-status ls-wizc-status-ok">
            <FontAwesomeIcon icon={faCheck} /> Alle Pflichtangaben sind
            vollständig.
          </span>
        )}
        <span className="ls-spacer" />
        <button
          type="button"
          className="ls-btn ls-sec"
          onClick={onCancel}
          disabled={saving}
        >
          Abbrechen
        </button>
        <button
          type="button"
          className="ls-btn ls-pri"
          onClick={onSave}
          disabled={saving || missing.length > 0}
        >
          {saving ? "Speichert …" : "Speichern"}
        </button>
      </footer>

      {confirm}
    </Modal>
  );
};
