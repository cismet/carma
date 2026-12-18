import { useState, type ReactNode } from "react";
import { PhotoStep } from "../components/PhotoStep";
import { useIsDesktop } from "../hooks/useIsDesktop";
import type { StepKey } from "../types/form";
import type { LeerstandProperties, PlacedPoint } from "../types/leerstand";
import type { Lookups } from "../types/lookups";
import type { RestoredDraft } from "./draftStore";
import { DesktopWizard } from "./DesktopWizard";
import { MobileWizard } from "./MobileWizard";
import { PHOTO_GROUPS, trimmed } from "./draft";
import { ConfirmDiscard } from "./parts";
import { NachnutzungStep } from "./steps/NachnutzungStep";
import { ObjektStep } from "./steps/ObjektStep";
import { PruefenStep } from "./steps/PruefenStep";
import { VerfuegbarStep } from "./steps/VerfuegbarStep";
import { useLeerstandForm } from "./useLeerstandForm";
import { useSave } from "./useSave";
import { scrollToSection } from "./wizard";

interface LeerstandFormProps {
  jwt: string;
  user: string;
  point: PlacedPoint;
  lookups: Lookups;
  existing?: LeerstandProperties;
  draftId: string;
  restored?: RestoredDraft;
  onSaved: (id: number) => void;
  onCancel: (kept: boolean) => void;
}

export const LeerstandForm = ({
  jwt,
  user,
  point,
  lookups,
  existing,
  draftId,
  restored,
  onSaved,
  onCancel,
}: LeerstandFormProps) => {
  const form = useLeerstandForm({
    jwt,
    user,
    point,
    lookups,
    existing,
    draftId,
    restored,
  });
  const save = useSave({ form, jwt, user, point, existing, onSaved });
  const isDesktop = useIsDesktop();
  const [step, setStep] = useState(0);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const { editing } = form;

  const cancel = () => {
    if (save.saving) return;
    if (form.dirty) setConfirmCancel(true);
    else void form.autosave.discard().then(() => onCancel(false));
  };

  const goTo = (index: number) =>
    isDesktop ? scrollToSection(index) : setStep(index);

  const content: Record<StepKey, ReactNode> = {
    fotos: (
      <PhotoStep
        groups={PHOTO_GROUPS}
        photos={form.draft.photos}
        onAdd={form.addPhotos}
        onRemove={form.removePhoto}
        slots={isDesktop}
      />
    ),
    objekt: <ObjektStep form={form} />,
    verfuegbar: <VerfuegbarStep form={form} />,
    nachnutzung: <NachnutzungStep form={form} user={user} />,
    pruefen: (
      <PruefenStep
        form={form}
        user={user}
        erfasser={existing?.erfasser}
        goTo={goTo}
      />
    ),
  };

  const shell = {
    title: editing ? "Leerstand bearbeiten" : "Leerstand erfassen",
    editing,
    sections: form.steps.map((s) => ({ ...s, content: content[s.key] })),
    missing: form.missing,
    saving: save.saving,
    progress: save.progress,
    saveError: save.saveError,
    confirm: confirmCancel && (
      <ConfirmDiscard
        editing={editing}
        canStore={!form.autosave.failed}
        onDiscard={() =>
          void form.autosave.discard().then(() => onCancel(false))
        }
        onStore={() => void form.autosave.keep().then(() => onCancel(true))}
        onKeep={() => setConfirmCancel(false)}
      />
    ),
    onCancel: cancel,
    onSave: () => void save.submit(),
  };

  return isDesktop ? (
    <DesktopWizard
      {...shell}
      subtitle={
        trimmed(form.address.value) ??
        (form.address.searching ? "Adresse wird gesucht …" : "–")
      }
    />
  ) : (
    <MobileWizard {...shell} step={step} setStep={setStep} />
  );
};
