import { defineApiFunction, type ApiFunction } from "@carma-api";

import type { AddonControl } from "../../lib/addon-control";
import type { AddonKind } from "../../lib/registry";
import { sleep, waitUntil } from "../../lib/wait-until";
import { compareApi, type CompareReport } from "./compare-api";
import {
  COMPARE_MODE,
  MODE_PANEL_COUNTS,
  panelCountApplies,
  type CompareMode,
} from "./compare-modes";
import type { useComparingActions } from "./comparing-actions";
import type { CompareLayerEntry } from "./comparing-layers";

type ComparingActions = Pick<
  ReturnType<typeof useComparingActions>,
  | "isOn"
  | "mode"
  | "orientation"
  | "panelCount"
  | "assignments"
  | "assignmentsPanelCount"
  | "setOn"
  | "setMode"
  | "setOrientation"
  | "setPanelCount"
  | "setAssignments"
>;

export type CompareFunctionDeps = {
  /** the comparison as the latest render has it */
  comparing: () => ComparingActions;
  /** what can be compared, bottom first; empty while the comparison is off */
  layers: () => readonly CompareLayerEntry[];
  addons: () => AddonControl;
  hasMap: () => boolean;
};

/** the addon that draws each mode */
const MODE_ADDON = {
  [COMPARE_MODE.swipe]: "compareSwipe",
  [COMPARE_MODE.arena]: "compareArena",
  [COMPARE_MODE.spyglass]: "compareSpyglass",
} as const satisfies Record<CompareMode, AddonKind>;

/** the map trails the layer list by a few frames, more after a new layer */
const LAYERS_PATIENCE_MS = 8_000;
const LAYERS_STEADY_MS = 500;
/** what was set is in the state with the next render */
const RENDER_MS = 100;

const reportOf = (
  { isOn, mode, orientation, panelCount, assignments }: ComparingActions,
  layers: readonly CompareLayerEntry[]
): CompareReport => ({
  enabled: isOn,
  mode,
  orientation,
  panelCount,
  layers: (isOn ? layers : []).map((layer) => ({
    layerId: layer.key,
    title: layer.title,
    background: layer.isBackground,
    visible: layer.visible,
    panels: (assignments?.[layer.key] ?? []).map((panel) => panel + 1),
  })),
});

/**
 * A route may bring the comparison without the addon of the wanted mode. The
 * returned function switches it on, and off again what it switched on for a
 * mode no longer wanted; null is no comparison at all.
 */
const createModeSwitch = () => {
  const switchedOn = new Set<AddonKind>();
  return (addons: AddonControl, mode: CompareMode | null) => {
    const wanted = mode && MODE_ADDON[mode];
    for (const kind of switchedOn) {
      if (kind !== wanted) {
        addons.set(kind, false);
        switchedOn.delete(kind);
      }
    }
    const row = addons.rows().find(({ kind }) => kind === wanted);
    if (!wanted || row?.mounted) {
      return;
    }
    const outcome = addons.set(wanted, true, row?.declared ? undefined : {});
    if (outcome.ok === false) {
      throw new Error(outcome.reason);
    }
    switchedOn.add(wanted);
  };
};

/** The code behind `compare-api.ts`. */
export const createCompareFunctions = ({
  comparing,
  layers,
  addons,
  hasMap,
}: CompareFunctionDeps): ApiFunction[] => {
  const switchMode = createModeSwitch();
  return [
    defineApiFunction({
      ...compareApi.getState,
      isAvailable: hasMap,
      run: () => reportOf(comparing(), layers()),
    }),
    defineApiFunction({
      ...compareApi.set,
      isAvailable: hasMap,
      run: async (wanted) => {
        const before = comparing();
        const isOn = wanted.enabled ?? before.isOn;
        const mode = wanted.mode ?? before.mode;
        const highestPanel = Math.max(
          0,
          ...(wanted.layers ?? []).flatMap(({ panels }) => panels)
        );
        const panelCount =
          wanted.panelCount ??
          (wanted.layers ? Math.max(2, highestPanel) : undefined);

        // everything that can be refused is, before anything moves
        if (wanted.layers && !isOn) {
          throw new Error(
            "layers get their panels while the comparison is on; give enabled: true"
          );
        }
        if (panelCount !== undefined && !panelCountApplies(mode, panelCount)) {
          throw new Error(
            `${mode} has ${MODE_PANEL_COUNTS[mode].join(
              ", "
            )} panels, not ${panelCount}`
          );
        }
        if (panelCount !== undefined && highestPanel > panelCount) {
          throw new Error(
            `there is no panel ${highestPanel} among ${panelCount}`
          );
        }

        if (wanted.mode) {
          before.setMode(wanted.mode);
        }
        if (wanted.orientation) {
          before.setOrientation(wanted.orientation);
        }
        if (panelCount !== undefined) {
          before.setPanelCount(panelCount);
        }
        if (wanted.enabled !== undefined) {
          before.setOn(wanted.enabled);
        }
        switchMode(addons(), isOn ? mode : null);
        if (isOn) {
          // the panels are handed out anew for a new number of them, once the
          // layers are known
          await waitUntil(
            () => {
              const now = comparing();
              return (
                now.isOn &&
                now.mode === mode &&
                (panelCount === undefined || now.panelCount === panelCount) &&
                now.assignmentsPanelCount === now.panelCount &&
                layers().length > 0
              );
            },
            { patienceMs: LAYERS_PATIENCE_MS, steadyMs: LAYERS_STEADY_MS }
          );
        }
        if (wanted.layers) {
          const known = layers().map(({ key }) => key);
          const unknown = wanted.layers.find(
            ({ layerId }) => !known.includes(layerId)
          );
          if (unknown) {
            throw new Error(
              `layer "${unknown.layerId}" cannot be compared; there are ${
                known.join(", ") || "none"
              }`
            );
          }
          const now = comparing();
          now.setAssignments(
            {
              ...now.assignments,
              ...Object.fromEntries(
                wanted.layers.map(({ layerId, panels }) => [
                  layerId,
                  panels.map((panel) => panel - 1).sort((a, b) => a - b),
                ])
              ),
            },
            now.panelCount
          );
        }
        await sleep(RENDER_MS);
        return reportOf(comparing(), layers());
      },
    }),
  ] satisfies ApiFunction[];
};
