import {
  defineApiFunction,
  isApiFunctionRegistered,
  type ApiFunction,
} from "@carma-api";

import { ADDON_API } from "./addon-api";
import type { AddonControl, AddonControlRow } from "./addon-control";
import { addonControlApi } from "./addon-control-api";
import {
  deleteWorkflow,
  findWorkflow,
  readWorkflows,
  saveWorkflow,
} from "./saved-workflows";
import { waitUntil } from "./wait-until";

/** an addon's code loads the first time it is switched on */
const ADDON_PATIENCE_MS = 10_000;

/** a row as it travels: the route's config stays, it may not serialise */
const rowOf = (row: AddonControlRow) => ({
  kind: row.kind,
  name: row.name,
  description: row.description,
  declared: row.declared,
  mounted: row.mounted,
  ...(row.lockedReason !== undefined && { lockedReason: row.lockedReason }),
  ...(row.blockAgents && { blockAgents: true }),
});

/** names of the API functions a kind registers while it runs */
const functionsOf = (kind: string): string[] =>
  Object.entries(ADDON_API)
    .filter(([addon]) => addon === kind)
    .flatMap(([, functions]) => functions.map(({ name }) => name));

const switchAddon = async (
  addons: AddonControl,
  kind: string,
  enabled: boolean,
  config?: Record<string, unknown>
) => {
  const isDeclared = addons
    .rows()
    .some((row) => row.kind === kind && row.declared);
  // {} asks for the defaults; an addon the route brings already has its own
  const isEmpty = config !== undefined && Object.keys(config).length === 0;
  const outcome = addons.set(
    kind,
    enabled,
    isDeclared && isEmpty ? undefined : config
  );
  if (outcome.ok === false) {
    throw new Error(outcome.reason);
  }
  const brought = functionsOf(kind);
  await waitUntil(
    () => brought.every((name) => isApiFunctionRegistered(name) === enabled),
    { patienceMs: ADDON_PATIENCE_MS }
  );
  return {
    row: rowOf(outcome.row),
    needs: outcome.needs,
    functions: brought.filter(isApiFunctionRegistered),
  };
};

/** The code behind `addon-control-api.ts`. */
export const createAddonControlFunctions = (
  addons: () => AddonControl
): ApiFunction[] =>
  [
    defineApiFunction({
      ...addonControlApi.listAddons,
      run: () => addons().rows().map(rowOf),
    }),
    defineApiFunction({
      ...addonControlApi.setAddon,
      run: ({ kind, enabled, config }) =>
        switchAddon(addons(), kind, enabled, config),
    }),
    defineApiFunction({
      ...addonControlApi.listWorkflows,
      run: () => readWorkflows(),
    }),
    defineApiFunction({
      ...addonControlApi.saveWorkflow,
      run: (workflow) => saveWorkflow(workflow),
    }),
    defineApiFunction({
      ...addonControlApi.deleteWorkflow,
      run: ({ name }) => {
        deleteWorkflow(name);
        return null;
      },
    }),
    defineApiFunction({
      ...addonControlApi.runWorkflow,
      run: ({ name, enabled }) => {
        const { kind, config } = findWorkflow(name);
        return switchAddon(
          addons(),
          kind,
          enabled,
          enabled ? config : undefined
        );
      },
    }),
  ] satisfies ApiFunction[];
