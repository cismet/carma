import { CopyReportButton } from "../components/CopyReportButton";
import type { SaveError } from "./useSave";

export const SaveErrorNote = ({ error }: { error: SaveError }) => (
  <div className="ls-note ls-note-bad" role="alert">
    <div>
      {error.lead}: <strong>{error.reason}.</strong>
    </div>
    <div className="ls-note-hint">
      Die Eingaben bleiben erhalten, bitte erneut versuchen.
    </div>
    <CopyReportButton report={error.report} />
  </div>
);

export const ConfirmDiscard = ({
  editing,
  onDiscard,
  onKeep,
}: {
  editing: boolean;
  onDiscard: () => void;
  onKeep: () => void;
}) => (
  <div className="ls-wiz-confirm">
    <div className="ls-wiz-confirm-sheet">
      <div className="ls-wiz-confirm-title">
        {editing ? "Änderungen verwerfen?" : "Erfassung verwerfen?"}
      </div>
      <div className="ls-wiz-confirm-text">
        {editing
          ? "Die App speichert nichts zwischen. Die Änderungen gehen verloren, der gespeicherte Leerstand bleibt unverändert."
          : "Die App speichert nichts zwischen. Fotos und Angaben dieser Erfassung gehen verloren."}
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <button
          type="button"
          className="ls-btn ls-sec"
          style={{ flex: 1 }}
          onClick={onDiscard}
        >
          Verwerfen
        </button>
        <button
          type="button"
          className="ls-btn ls-pri"
          style={{ flex: 1 }}
          onClick={onKeep}
        >
          {editing ? "Weiter bearbeiten" : "Weiter erfassen"}
        </button>
      </div>
    </div>
  </div>
);
