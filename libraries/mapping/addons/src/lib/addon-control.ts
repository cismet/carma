import { useMemo, useRef } from "react";

import {
  applyAddonOverrides,
  EMPTY_ADDON_OVERRIDES,
  toggleAddonOverride,
  type AddonOverridesState,
} from "./addon-overrides";
import { usePersistedAddonOverrides } from "./addon-overrides-storage";
import { addonRows, NEEDS_CONFIG_HINT, type AddonRow } from "./addon-rows";
import { ADDON_TEXTS } from "./addon-texts";
import { useAddonStore, useRouteAddons } from "./AddonStateContext";
import {
  addonRegistry,
  canRunKind,
  normalizeAddonEntries,
  type AddonEntry,
  type AddonKind,
} from "./registry";

/**
 * Lists and switches the addons of the current route from code, with the locks
 * of the `addonManager` panel. Unlike the panel it can also switch on an addon
 * the route does not declare and that needs settings, when the caller brings
 * them. It works on a route without a manager as well; a switch then lasts
 * until the page is reloaded or the route changes.
 *
 * Who may switch what is not decided here. A row says when a kind is flagged
 * `blockAgents`, and whoever acts for an AI has to respect that; the caged
 * assistant bridge does.
 */

export type AddonControlRow = AddonRow & {
  /** short German name */
  name: string;
  /** one line of German saying what the addon does on the page */
  description: string;
  /** an AI may not switch this one, see `AddonRegistryEntry` */
  blockAgents?: boolean;
};

export type AddonSwitchOutcome =
  | {
      ok: true;
      row: AddonControlRow;
      /** channels the kind reads and nothing that is on writes */
      needs: string[];
    }
  | { ok: false; reason: string };

export type AddonControl = {
  rows: () => AddonControlRow[];
  /**
   * `config` is for an addon the route does not declare; a declared one runs
   * with the settings of the route, and giving others is refused.
   */
  set: (
    kind: string,
    enabled: boolean,
    config?: Record<string, unknown>
  ) => AddonSwitchOutcome;
};

export const BRING_CONFIG_HINT =
  "braucht Einstellungen: beim Einschalten als config mitgeben";
export const DECLARED_CONFIG_HINT =
  "die Route deklariert dieses Addon mit eigenen Einstellungen; sie werden nicht ersetzt";

/** what a route declares and what was switched on it */
type AddonView = {
  addons: readonly AddonEntry[] | undefined;
  overrides: AddonOverridesState | undefined;
  /** whether the app has a Redux store, which some kinds need */
  hasStore: boolean;
};

export const addonControlRows = ({
  addons,
  overrides,
  hasStore,
}: AddonView): AddonControlRow[] =>
  addonRows(addons, overrides, hasStore).map((row) => ({
    ...row,
    ...ADDON_TEXTS[row.kind],
    blockAgents: addonRegistry[row.kind].blockAgents,
    lockedReason:
      row.lockedReason !== NEEDS_CONFIG_HINT
        ? row.lockedReason
        : // on already means the settings were brought, so it can go off again
        row.mounted
        ? undefined
        : BRING_CONFIG_HINT,
  }));

const channelsWritten = ({
  addons,
  overrides,
  hasStore,
}: AddonView): Set<string> =>
  new Set(
    applyAddonOverrides(normalizeAddonEntries(addons), overrides)
      .filter(({ kind }) => canRunKind(kind, hasStore))
      .flatMap(({ kind }) => addonRegistry[kind].provides ?? [])
  );

/** The switch as a calculation: the overrides afterwards, or why not. */
export const switchAddon = (
  view: AddonView,
  kind: string,
  enabled: boolean,
  config?: Record<string, unknown>
):
  | { ok: true; kind: AddonKind; overrides: AddonOverridesState }
  | { ok: false; reason: string } => {
  const row = addonControlRows(view).find(
    (candidate) => candidate.kind === kind
  );
  if (!row) {
    return { ok: false, reason: `unbekanntes Addon "${kind}"` };
  }
  const configured = enabled && config !== undefined;
  if (configured && row.declared) {
    return { ok: false, reason: DECLARED_CONFIG_HINT };
  }
  const { lockedReason } = row;
  // switching off never needs settings
  const settled =
    lockedReason === BRING_CONFIG_HINT && (configured || !enabled);
  if (lockedReason && !settled) {
    return { ok: false, reason: lockedReason };
  }
  return {
    ok: true,
    kind: row.kind,
    overrides: toggleAddonOverride(
      view.overrides ?? EMPTY_ADDON_OVERRIDES,
      row.kind,
      enabled,
      config
    ),
  };
};

/**
 * The addons of this route for code that lists and switches them. Must render
 * inside `AddonProvider`, like the addon host itself.
 */
export const useAddonControl = (): AddonControl => {
  const addons = useRouteAddons();
  const [overrides, updateOverrides] = usePersistedAddonOverrides();
  // calls come in between renders, and several may come before the next one
  const hasStore = useAddonStore() !== undefined;
  const viewRef = useRef<AddonView>({ addons, overrides, hasStore });
  viewRef.current = { addons, overrides, hasStore };

  return useMemo<AddonControl>(
    () => ({
      rows: () => addonControlRows(viewRef.current),
      set: (kind, enabled, config) => {
        const result = switchAddon(viewRef.current, kind, enabled, config);
        if (result.ok === false) {
          return result;
        }
        updateOverrides((previous) =>
          toggleAddonOverride(previous, result.kind, enabled, config)
        );
        const view: AddonView = {
          ...viewRef.current,
          overrides: result.overrides,
        };
        viewRef.current = view;

        const row = addonControlRows(view).find(
          (candidate) => candidate.kind === result.kind
        );
        if (!row) {
          return { ok: false, reason: `unbekanntes Addon "${kind}"` };
        }
        const written = channelsWritten(view);
        const needs = enabled
          ? (addonRegistry[result.kind].requires ?? []).filter(
              (channel) => !written.has(channel)
            )
          : [];
        return { ok: true, row, needs: [...needs] };
      },
    }),
    [updateOverrides]
  );
};
