import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faImages } from "@fortawesome/free-regular-svg-icons";
import {
  faCamera,
  faCheck,
  faPlus,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";

export interface CapturedPhoto {
  id: string;
  file?: File;
  /** object URL for the thumbnail, revoked by the form */
  url: string;
}

export interface PhotoGroup<K extends string = string> {
  name: K;
  /** short name in the summary */
  short: string;
  label: string;
  artKey: number;
  min: number;
  max: number;
}

const hasCamera = () => window.matchMedia("(any-pointer: coarse)").matches;

interface PhotoStepProps<K extends string> {
  groups: PhotoGroup<K>[];
  photos: Record<K, CapturedPhoto[]>;
  onAdd: (group: K, files: File[]) => void;
  onRemove: (group: K, id: string) => void;
  slots?: boolean;
}

const countState = (group: PhotoGroup, count: number) =>
  count >= group.min && count > 0
    ? "ls-done"
    : group.min === 0
    ? "ls-optional"
    : "";

/**
 * Step 1 of the capture wizard: one card per photo group. The camera tile
 * hands over to the camera app of the phone (touch devices only), the other
 * tile to the photo library or file picker.
 */
export const PhotoStep = <K extends string>({
  groups,
  photos,
  onAdd,
  onRemove,
  slots,
}: PhotoStepProps<K>) => {
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  // both inputs are shared, the group is remembered while the picker is open
  const target = useRef<K>();
  const [dropTarget, setDropTarget] = useState<K>();
  const camera = hasCamera();

  const open = (group: K, input: HTMLInputElement | null) => {
    target.current = group;
    input?.click();
  };

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (target.current !== undefined && files.length > 0) {
      onAdd(target.current, files);
    }
  };

  const dropProps = (group: PhotoGroup<K>, full: boolean) =>
    full
      ? {}
      : {
          onDragOver: (e: DragEvent) => {
            e.preventDefault();
            setDropTarget(group.name);
          },
          onDragLeave: (e: DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropTarget(undefined);
            }
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            setDropTarget(undefined);
            const files = Array.from(e.dataTransfer.files).filter((f) =>
              f.type.startsWith("image/")
            );
            if (files.length > 0) onAdd(group.name, files);
          },
        };

  const inputs = (
    <>
      {camera && (
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={onFiles}
        />
      )}
      <input
        ref={libraryRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={onFiles}
      />
    </>
  );

  if (slots) {
    return (
      <div className="ls-pcards">
        {groups.map((group) => {
          const current = photos[group.name];
          const count = current.length;
          const full = count >= group.max;
          const state = countState(group, count);
          return (
            <section
              key={group.name}
              className={
                "ls-pcard" + (dropTarget === group.name ? " ls-drop" : "")
              }
              {...dropProps(group, full)}
            >
              <div className="ls-pcard-hd">
                <span>{group.label}</span>
                <span className={`ls-photo-count ${state}`}>
                  {state === "ls-done" && <FontAwesomeIcon icon={faCheck} />}
                  {count}/{group.max}
                </span>
              </div>
              <div className="ls-pslots">
                {current.map((photo) => (
                  <div key={photo.id} className="ls-pslot">
                    <img src={photo.url} alt={group.label} />
                    <button
                      type="button"
                      onClick={() => onRemove(group.name, photo.id)}
                      aria-label="Foto entfernen"
                    >
                      <FontAwesomeIcon icon={faXmark} />
                    </button>
                  </div>
                ))}
                {!full && camera && (
                  <button
                    type="button"
                    className={
                      "ls-pslot ls-pslot-add ls-pslot-cam" +
                      (count < group.min ? " ls-pslot-req" : "")
                    }
                    onClick={() => open(group.name, cameraRef.current)}
                    aria-label={`Foto aufnehmen: ${group.label}`}
                  >
                    <FontAwesomeIcon icon={faCamera} />
                    <span>Foto</span>
                  </button>
                )}
                {!full && (
                  <button
                    type="button"
                    className={
                      "ls-pslot ls-pslot-add" +
                      (!camera && count < group.min ? " ls-pslot-req" : "")
                    }
                    onClick={() => open(group.name, libraryRef.current)}
                    aria-label={
                      camera
                        ? `Aus der Mediathek wählen: ${group.label}`
                        : `Foto hinzufügen: ${group.label}`
                    }
                    title={
                      camera ? undefined : "Foto wählen oder hierher ziehen"
                    }
                  >
                    <FontAwesomeIcon icon={camera ? faImages : faPlus} />
                    {camera && <span>Mediathek</span>}
                  </button>
                )}
                {Array.from({
                  length: Math.max(0, group.max - count - (camera ? 2 : 1)),
                }).map((_, i) => (
                  <div key={i} className="ls-pslot ls-pslot-empty" />
                ))}
              </div>
            </section>
          );
        })}
        {inputs}
      </div>
    );
  }

  return (
    <div>
      {groups.map((group) => {
        const current = photos[group.name];
        const count = current.length;
        return (
          <section key={group.name} className="ls-photo-group">
            <div className="ls-photo-group-hd">
              <div>
                <div className="ls-photo-group-title">{group.label}</div>
                <div className="ls-photo-group-hint">
                  {group.min > 0
                    ? `mindestens ${group.min}, bis zu ${group.max}`
                    : `freiwillig, bis zu ${group.max}`}
                </div>
              </div>
              <span className={`ls-photo-count ${countState(group, count)}`}>
                {count}/{group.max}
              </span>
            </div>
            <div className="ls-thumbs">
              {current.map((photo) => (
                <div key={photo.id} className="ls-thumb">
                  <img src={photo.url} alt={group.label} />
                  <button
                    type="button"
                    onClick={() => onRemove(group.name, photo.id)}
                    aria-label="Foto entfernen"
                  >
                    <FontAwesomeIcon icon={faXmark} />
                  </button>
                </div>
              ))}
              {count < group.max && (
                <>
                  {camera && (
                    <button
                      type="button"
                      className="ls-photo-tile ls-photo-tile-pri"
                      onClick={() => open(group.name, cameraRef.current)}
                      aria-label={`Foto aufnehmen: ${group.label}`}
                    >
                      <FontAwesomeIcon icon={faCamera} />
                      <span>Foto</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={
                      "ls-photo-tile" + (camera ? "" : " ls-photo-tile-pri")
                    }
                    onClick={() => open(group.name, libraryRef.current)}
                    aria-label={`Aus der Mediathek wählen: ${group.label}`}
                  >
                    <FontAwesomeIcon icon={faImages} />
                    <span>Mediathek</span>
                  </button>
                </>
              )}
            </div>
          </section>
        );
      })}
      {inputs}
    </div>
  );
};
