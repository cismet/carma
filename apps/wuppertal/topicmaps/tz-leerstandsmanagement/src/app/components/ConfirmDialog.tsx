import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useIsDesktop } from "../hooks/useIsDesktop";

interface ConfirmDialogProps {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog = ({
  title,
  text,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) => {
  const isDesktop = useIsDesktop();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return createPortal(
    <div
      className={"ls-confirm-layer" + (isDesktop ? " ls-wizc" : "")}
      style={{ zIndex: 2900000002 }}
    >
      <div
        className="ls-wiz-confirm"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="ls-wiz-confirm-sheet">
          <div className="ls-wiz-confirm-title">{title}</div>
          <div className="ls-wiz-confirm-text">{text}</div>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              className="ls-btn ls-sec"
              style={{ flex: 1 }}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
            <button
              type="button"
              className="ls-btn ls-pri"
              style={{ flex: 1 }}
              onClick={onCancel}
            >
              {cancelLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
