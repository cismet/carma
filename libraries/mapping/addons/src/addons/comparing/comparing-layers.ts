import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Store } from "redux";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { Layer, LayerStackEntry } from "@carma-mapping/layers";
import { useMapLayers } from "@carma-mapping/engines/maplibre";
import { resolveLayerIconUrl } from "@carma-mapping/utils";

import { useAddonState } from "../../lib/AddonStateContext";
import { useComparingActions, type CompareAssignments } from "./comparing-actions";
import { MAX_PANELS } from "./compare-modes";
import { groupLayers } from "./stage/roles";

// where the pane and the panel-count heuristic both read it from
export { MAX_PANELS };

/**
 * One assignable block in the control pane: what `roles.ts` groups by
 * `carmaLayerId`, carrying the title the layer bar shows for it.
 *
 * The titles cannot come from the map: a `LibreLayer` has a source url and a
 * layer name, never the human title, which lives in the host's layer stack. So
 * the control reads them from the host store and publishes them, and the pane
 * stays a plain consumer of the channel.
 */
export type CompareLayerEntry = {
  /** `carmaLayerId`, the key roles are assigned against */
  key: string;
  title: string;
  isBackground: boolean;
  /** whether the layer bar has this one switched on */
  visible: boolean;
  /** the layer's own icon, the same image the layer bar shows */
  iconUrl?: string;
};

type LayerStackState = {
  mapping?: {
    layers?: LayerStackEntry[];
    backgroundLayer?: { id?: string; title?: string; visible?: boolean };
  };
};

/** one assignable layer as the host's layer stack has it, in stack order */
type StackLayer = {
  id: string;
  title: string;
  visible: boolean;
  iconUrl?: string;
};

/**
 * The layers in stack order, bottom-most first, which is also the order they
 * are drawn in. Groups contribute their members, since that is the level the
 * map's own layers are keyed at. Ids beginning with `__` are the host's own
 * rows for modes like measurement and the comparison itself, which are not map
 * content and have nothing to assign. A hidden group is skipped whole: its
 * members are off the map whatever their own flag says.
 */
export const collectLayers = (
  entries: LayerStackEntry[] | undefined,
  into: StackLayer[]
) => {
  for (const entry of entries ?? []) {
    // groups carry their members in `layers`
    const nested = (entry as { layers?: LayerStackEntry[] }).layers;
    if (nested) {
      if (entry.visible !== false) {
        collectLayers(nested, into);
      }
      continue;
    }
    if (entry.id && entry.title && !entry.id.startsWith("__")) {
      into.push({
        id: entry.id,
        title: entry.title,
        visible: entry.visible !== false,
        iconUrl: resolveLayerIconUrl(entry as Layer),
      });
    }
  }
  return into;
};

/**
 * Read through the injected store rather than `useSelector`, since libraries
 * must not depend on react-redux. Both snapshots return the stored references,
 * so unrelated actions do not re-render.
 */
const useStackLayers = (store: Store) => {
  const layerStack = useSyncExternalStore(
    store.subscribe,
    () => (store.getState() as LayerStackState).mapping?.layers
  );
  const background = useSyncExternalStore(
    store.subscribe,
    () => (store.getState() as LayerStackState).mapping?.backgroundLayer
  );
  return useMemo(
    () => ({
      layers: collectLayers(layerStack, []),
      background: background?.id
        ? {
            id: background.id,
            title: background.title ?? background.id,
            visible: background.visible !== false,
          }
        : undefined,
    }),
    [layerStack, background]
  );
};

/**
 * Publishes the assignable blocks while the comparison runs.
 *
 * The list is derived from the map's own layers, not from the store, so its
 * keys are exactly the keys a panel's content is filtered by; the store only
 * supplies the titles. Order is the map's draw order, bottom-most first, the
 * same as `groupLayers`.
 */
export const usePublishCompareLayers = (
  store: Store,
  libreMap: MaplibreMap | null,
  active: boolean
) => {
  const [, setEntries] = useAddonState("compareLayers");
  const layers = useMapLayers(libreMap);
  const stack = useStackLayers(store);
  const {
    panelCount,
    suggestPanelCount,
    assignments,
    assignmentsPanelCount,
    assignmentsClosed,
    setAssignments,
  } = useComparingActions();

  const { entries, mapHasCaughtUp } = useMemo(() => {
    if (!active) {
      return { entries: [] as CompareLayerEntry[], mapHasCaughtUp: false };
    }
    // The keys come from the map, whose grouping is what a panel's content is
    // filtered by, but the list itself follows the layer stack: a layer that is
    // switched off is not on the map at all (the host's converter skips it), and
    // dropping its row would take it out of reach of the pane that switched it
    // off.
    const groupKeys = new Set(groupLayers(layers).map((group) => group.key));
    const result: CompareLayerEntry[] = [];
    if (stack.background) {
      result.push({
        key: stack.background.id,
        title: stack.background.title,
        isBackground: true,
        visible: stack.background.visible,
      });
    }
    // A layer the stack has switched on but the map has not built yet. The map
    // trails the store by a few frames whenever a route settles or the module
    // reloads, and during those frames the list is short of the layers that are
    // on their way.
    let waiting = false;
    stack.layers.forEach((layer) => {
      if (!groupKeys.has(layer.id) && layer.visible) {
        // on the stack but not on the map: nothing this comparison can show
        waiting = true;
        return;
      }
      result.push({
        key: layer.id,
        title: layer.title,
        isBackground: false,
        visible: layer.visible,
        iconUrl: layer.iconUrl,
      });
    });
    return { entries: result, mapHasCaughtUp: !waiting };
  }, [active, layers, stack]);

  useEffect(() => {
    setEntries(entries);
  }, [entries, setEntries]);

  // Comparing four aerials means wanting four panels, so the layout starts as
  // the layers suggest: one panel per foreground block, within what the built
  // modes can split into. It stops following as soon as the user picks a count
  // or ticks a cell, since from then on the layout is theirs.
  useEffect(() => {
    if (!active || !mapHasCaughtUp || entries.length === 0) {
      return;
    }
    const foreground = entries.filter(
      (entry) => !entry.isBackground && entry.visible
    ).length;
    suggestPanelCount(Math.min(MAX_PANELS, Math.max(foreground, 2)));
  }, [active, mapHasCaughtUp, entries, suggestPanelCount]);

  useEffect(() => {
    // Waiting on the map is not the same as being told the layers are gone. A
    // list that is still filling would otherwise be written down as the whole
    // truth, and the layers arriving after it would each count as newly added.
    if (!active || !mapHasCaughtUp || entries.length === 0) {
      return;
    }
    // a changed panel count starts over: the old ticks were made about panels
    // that are not the ones on screen any more
    const previous =
      assignmentsPanelCount === panelCount ? assignments : undefined;
    const next = reconcileAssignments(
      entries,
      previous,
      panelCount,
      assignmentsClosed
    );
    // a closed assignment is written even when nothing moved, since the write
    // is what opens it again for the blocks added from here on
    if (next !== assignments || assignmentsClosed) {
      setAssignments(next, panelCount);
    }
  }, [
    active,
    assignments,
    assignmentsClosed,
    assignmentsPanelCount,
    entries,
    mapHasCaughtUp,
    panelCount,
    setAssignments,
  ]);
};

/** The blocks the pane offers, newest-on-top first, as the layer bar shows them. */
export const useCompareLayerEntries = (): CompareLayerEntry[] => {
  const [entries] = useAddonState("compareLayers");
  return useMemo(() => (entries ?? []).slice().reverse(), [entries]);
};

/**
 * The assignment to start from, stated over the draw order: the topmost blocks
 * go one to each panel, topmost to the last panel so the pane's list reads in
 * the panels' order, and everything below them is shown in all of them. Same
 * rule `deriveImplicitRoles` applies, which is what the comparison ran on
 * before the assignment was editable.
 */
const implicitPanelsFor = (
  indexFromTop: number,
  panelCount: number
): number[] =>
  indexFromTop < panelCount
    ? [panelCount - 1 - indexFromTop]
    : Array.from({ length: panelCount }, (_, panel) => panel);

/**
 * Keeps the assignment in step with the layers on the map: seeds it from the
 * implicit rule when the mode starts, and gives a layer added while comparing
 * every panel so that adding it visibly does something. Returns the previous
 * object unchanged when nothing moved, so it can run on every entry change
 * without looping.
 *
 * `closed` (see `CompareState.assignmentsClosed`): the assignment came from a
 * definition and is complete, so a block it does not name was never part of
 * the comparison and goes in no panel. The base map is the exception: its key
 * is the receiver's own and rarely the sender's, and a comparison over a blank
 * map is not what anyone shared.
 *
 * A key the list does not mention is left where it is rather than dropped. The
 * list is built from the layers the map has, and a layer can be missing from it
 * for a moment without being gone: while a route settles, while a style is
 * swapped, while the module reloads. Dropping it there would cost the user the
 * arrangement they made, and the layer would come back counting as newly added,
 * which is what puts it in every panel. What it costs to keep is an entry for a
 * layer nobody can see, which nothing reads and which the next assignment for
 * that key overwrites.
 */
const reconcileAssignments = (
  entries: CompareLayerEntry[],
  previous: CompareAssignments | undefined,
  panelCount: number,
  closed: boolean
): CompareAssignments => {
  const everyPanel = Array.from({ length: panelCount }, (_, panel) => panel);
  const next: CompareAssignments = {};

  // what the assignment already says, held to the panels that exist
  if (previous) {
    Object.keys(previous).forEach((key) => {
      next[key] = previous[key].filter((panel) => panel < panelCount);
    });
  }

  entries.forEach((entry, index) => {
    if (!previous) {
      // entries are in draw order, bottom first; the rule is stated from the top
      next[entry.key] = implicitPanelsFor(
        entries.length - 1 - index,
        panelCount
      );
      return;
    }
    if (!(entry.key in previous)) {
      next[entry.key] = closed && !entry.isBackground ? [] : everyPanel;
    }
  });

  if (!previous) {
    return next;
  }
  const keys = Object.keys(next);
  const unchanged =
    keys.length === Object.keys(previous).length &&
    keys.every((key) => {
      const before = previous[key];
      const after = next[key];
      return (
        before !== undefined &&
        before.length === after.length &&
        before.every((panel, i) => panel === after[i])
      );
    });
  return unchanged ? previous : next;
};
