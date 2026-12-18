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
  canStore,
  onDiscard,
  onStore,
  onKeep,
}: {
  editing: boolean;
  canStore: boolean;
  onDiscard: () => void;
  onStore: () => void;
  onKeep: () => void;
}) => {
  const what = editing ? "Die Änderungen" : "Fotos und Angaben";
  return (
    <div className="ls-wiz-confirm">
      <div className="ls-wiz-confirm-sheet">
        <div className="ls-wiz-confirm-title">
          {canStore
            ? "Als Entwurf behalten?"
            : editing
            ? "Änderungen verwerfen?"
            : "Erfassung verwerfen?"}
        </div>
        <div className="ls-wiz-confirm-text">
          {canStore
            ? `${what} bleiben als Entwurf auf diesem Gerät und sind auf der Karte markiert. Sie können die Bearbeitung dort jederzeit fortsetzen.`
            : `Der Entwurf konnte auf diesem Gerät nicht gespeichert werden. ${what} gehen verloren${
                editing ? ", der gespeicherte Leerstand bleibt unverändert" : ""
              }.`}
        </div>
        {canStore && (
          <button
            type="button"
            className="ls-btn ls-pri"
            style={{ width: "100%", marginBottom: 10 }}
            onClick={onStore}
          >
            Als Entwurf behalten
          </button>
        )}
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
            className={"ls-btn " + (canStore ? "ls-sec" : "ls-pri")}
            style={{ flex: 1 }}
            onClick={onKeep}
          >
            {editing ? "Weiter bearbeiten" : "Weiter erfassen"}
          </button>
        </div>
      </div>
    </div>
  );
};
