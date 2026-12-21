import { useRef, useState } from "react";
import { buildErrorReport } from "../helper/errorReport";
import { idOfKey } from "../helper/lookups";
import { compressImage, uploadPhoto } from "../helper/photoUpload";
import { saveLeerstand, updateLeerstand } from "../helper/leerstandApi";
import { describeError, describeErrorParts, inStep } from "../helper/request";
import type {
  LeerstandProperties,
  NewLeerstandPhoto,
  PlacedPoint,
} from "../types/leerstand";
import {
  PHOTO_GROUPS,
  draftToInput,
  nachnutzungChanged,
  removedPhotos,
} from "./draft";
import type { LeerstandFormState } from "./useLeerstandForm";

export interface SaveError {
  lead: string;
  reason: string;
  report: string;
}

/** uploads new photos, then creates or updates the Leerstand */
export const useSave = ({
  form,
  jwt,
  user,
  point,
  existing,
  onSaved,
}: {
  form: LeerstandFormState;
  jwt: string;
  user: string;
  point: PlacedPoint;
  existing?: LeerstandProperties;
  onSaved: (id: number) => void;
}) => {
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string>();
  const [saveError, setSaveError] = useState<SaveError>();
  const attempts = useRef(0);
  const { draft, uploaded, lookups } = form;

  const newFiles = () =>
    PHOTO_GROUPS.flatMap((group) =>
      draft.photos[group.name].flatMap(({ id, file }) =>
        file ? [{ id, file, group }] : []
      )
    );

  const uploadNewPhotos = async () => {
    const jobs = newFiles();
    const photos: NewLeerstandPhoto[] = [];
    for (const [i, { id, file, group }] of jobs.entries()) {
      const n = `${i + 1} von ${jobs.length}`;
      setProgress(`Foto ${n} wird hochgeladen …`);
      let link = uploaded.current.get(id);
      if (!link) {
        const blob = await compressImage(file);
        link = await inStep(`beim Hochladen von Foto ${n}`, () =>
          uploadPhoto(jwt, blob)
        );
        uploaded.current.set(id, link);
      }
      photos.push({
        link,
        artId: idOfKey(lookups.fotoArt, group.artKey),
        beschreibung: group.label,
      });
    }
    return photos;
  };

  const errorReport = (error: unknown) => {
    const files = newFiles().map((job) => job.file);
    const megabytes = files.reduce((sum, f) => sum + f.size, 0) / 1_000_000;
    return buildErrorReport({
      action: existing
        ? `Leerstand ${existing.id} ändern`
        : "Leerstand speichern",
      message: describeError(error),
      error,
      user,
      jwt,
      context: {
        "Save attempt": attempts.current,
        Photos: `${files.length} new (${PHOTO_GROUPS.map(
          (g) => `${g.short} ${draft.photos[g.name].length}`
        ).join(", ")}), ${megabytes.toFixed(1)} MB before compression`,
        "Photos uploaded": `${uploaded.current.size} of ${files.length}`,
        Location: `${point.utm.map(Math.round).join(", ")} (EPSG:25832)`,
      },
    });
  };

  const submit = async () => {
    if (form.missing.length > 0 || saving) return;
    setSaving(true);
    setSaveError(undefined);
    attempts.current += 1;
    try {
      const photos = await uploadNewPhotos();
      setProgress("Datensatz wird gespeichert …");
      const input = draftToInput(
        draft,
        form.d,
        lookups,
        form.address.value,
        photos,
        existing
      );
      if (existing) {
        const removed = removedPhotos(existing, form.initialDraft, draft);
        await updateLeerstand(
          jwt,
          user,
          existing,
          input,
          removed,
          nachnutzungChanged(form.initialDraft, draft)
        );
        await form.autosave.discard();
        onSaved(existing.id);
      } else {
        const id = await saveLeerstand(jwt, user, { ...input, utm: point.utm });
        await form.autosave.discard();
        onSaved(id);
      }
    } catch (e) {
      console.error("[LEERSTAND] save failed", e);
      void form.autosave.saveNow();
      setSaveError({ ...describeErrorParts(e), report: errorReport(e) });
    } finally {
      setSaving(false);
      setProgress(undefined);
    }
  };

  return { saving, progress, saveError, submit };
};
