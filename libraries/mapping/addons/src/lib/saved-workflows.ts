import type { SavedWorkflow } from "./addon-control-api";
import { isRecord } from "./host-state";

/**
 * Saved workflows of this page, kept in the browser's localStorage under the
 * carma prefix (the same convention as the flow field's saved state), so they
 * survive a reload and stay with this browser. The key is the one the
 * assistant bridge wrote before the functions moved here.
 */
export const WORKFLOWS_STORAGE_KEY = "carma::assistantWorkflows";

const isWorkflow = (value: unknown): value is SavedWorkflow =>
  isRecord(value) &&
  typeof value["name"] === "string" &&
  typeof value["kind"] === "string" &&
  (value["config"] === undefined || isRecord(value["config"]));

export const readWorkflows = (): SavedWorkflow[] => {
  const raw = window.localStorage.getItem(WORKFLOWS_STORAGE_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isWorkflow) : [];
  } catch {
    return [];
  }
};

const writeWorkflows = (workflows: SavedWorkflow[]) => {
  window.localStorage.setItem(WORKFLOWS_STORAGE_KEY, JSON.stringify(workflows));
};

/** saves under the name, replacing a workflow with the same name */
export const saveWorkflow = (
  workflow: SavedWorkflow
): { replaced: boolean } => {
  const workflows = readWorkflows();
  const others = workflows.filter(({ name }) => name !== workflow.name);
  writeWorkflows([...others, workflow]);
  return { replaced: others.length < workflows.length };
};

/** the saved workflow with the name; throws when there is none */
export const findWorkflow = (name: string): SavedWorkflow => {
  const workflows = readWorkflows();
  const workflow = workflows.find((entry) => entry.name === name);
  if (!workflow) {
    const names = workflows.map((entry) => entry.name).join(", ");
    throw new Error(
      `no saved workflow "${name}"; this page has ${names || "none"}`
    );
  }
  return workflow;
};

/** deletes the workflow with the name; throws when there is none */
export const deleteWorkflow = (name: string) => {
  const { name: found } = findWorkflow(name);
  writeWorkflows(readWorkflows().filter((workflow) => workflow.name !== found));
};
