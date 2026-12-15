import type { ReactNode } from "react";
import type { MissingEntry, WizardStep } from "../types/form";
import type { SaveError } from "./useSave";

/** props both wizard layouts share */
export interface WizardShellProps {
  title: string;
  editing: boolean;
  sections: (WizardStep & { content: ReactNode })[];
  missing: MissingEntry[];
  saving: boolean;
  progress?: string;
  saveError?: SaveError;
  confirm: ReactNode;
  onCancel: () => void;
  onSave: () => void;
}

export const missingText = (n: number) =>
  n === 1 ? "Eine Pflichtangabe fehlt noch" : `${n} Pflichtangaben fehlen noch`;

export const closeLabel = (editing: boolean) =>
  editing ? "Bearbeiten abbrechen" : "Erfassung abbrechen";

export const sectionId = (index: number) => `ls-wizc-sec-${index}`;

export const scrollToSection = (index: number) =>
  document
    .getElementById(sectionId(index))
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
