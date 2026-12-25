import { useCallback } from "react";

import { useAddonState } from "../../lib/AddonStateContext";
import { useIsCagedAvailable } from "../../lib/caged-addons";
import { normalizeFrameScale } from "./frame-fetch";

/**
 * Everything about the running time series, in one channel.
 *
 * Three places read it and none of them owns it: the layer-bar row draws the
 * title and the current step, the ribbon in the interaction view scrubs it, and
 * the addon itself keeps the map layer in step with it. Local state in any of
 * the three would be invisible to the other two.
 */
export type TimeSliderState = {
  /** whether the series is on the map; the row exists exactly while it is */
  isOn: boolean;
  /** what the row and the ribbon call the series */
  title: string;
  /**
   * The series source, verbatim from its `TimeSeriesDefinition`. In the
   * channel rather than in the addon's config, so a workflow card can launch
   * a series into an engine that was mounted bare.
   */
  wmsUrl: string;
  layers: readonly string[];
  styles: string;
  /**
   * Per-step colour fields of a vector series, see `TimeSeriesDefinition`;
   * empty for a WMS series.
   */
  colorFields: readonly string[];
  /**
   * Alternative colourings of a vector series, see `TimeSeriesDefinition`;
   * empty when it has a single one. The active set's fields, labels and
   * legend take the place of the series' own, see `activeColorFieldSet`.
   */
  colorFieldSets: readonly ColorFieldSet[];
  /** which of `colorFieldSets` is on the map */
  colorFieldSetIndex: number;
  /** see `TimeSeriesDefinition.frameScale`; 1 when the series set none */
  frameScale: number;
  /** sub-steps between two steps while blending; kept raw for pacing */
  intermediateValuesCount: number;
  /** slider position, in sub-steps when blending and in whole steps when not */
  value: number;
  /** highest position the slider may take */
  max: number;
  /** sub-steps per time step; 1 without cage */
  stepsPerUnit: number;
  /** what the ribbon shows per time step */
  labels: readonly string[];
  isPlaying: boolean;
  /** multiplies the configured play interval */
  speed: number;
  /** layer opacity, 0..1 */
  opacity: number;
  /**
   * Frames the caged layer has cached for the current viewport. Undefined until
   * the first one lands, which is also what a failing WMS looks like, so it
   * must not be shown as a count.
   */
  loaded?: number;
  /** frames of the current viewport the crossfade gave up on */
  failed?: number;
  /**
   * Whether the engine's clock may advance, see `clockMayRun`; with frames
   * from the http cache it holds until all of them are in. Mirrored here for
   * the outlet, which tells its remote. Undefined before the engine said.
   */
  clockReady?: boolean;
  /** whether the caged interpolation is in this build */
  isBlending: boolean;
  /**
   * Whether the ribbon is open. The host app owns that fact, so it is mirrored
   * in here: the control-column button and the layer-bar row both colour
   * themselves from it, and neither may read the app's store.
   */
  panelOpen: boolean;
  /** what the row's info view says about the series; all optional */
  description?: string;
  metaDataText?: string;
  links?: { url: string; text: string }[];
  /**
   * Legend images **as declared** by the series, empty when it declared none.
   * The derived fallback is not kept here: it would be persisted with the row
   * and come back as if it had been declared, which is how a legend url built
   * by an older version of `derivedSeriesLegend` survives a code change.
   */
  legend?: readonly string[];
  /** see `permanent` on the definition */
  permanent: boolean;
  anchorLayerId?: string;
  /**
   * Whether the host has the series hidden, i.e. the eye of the layer that
   * launched it is off. The series stays launched and keeps its position; its
   * map layers go and the clock stops until it is shown again.
   */
  isHidden: boolean;
};

export const TIME_SLIDER_STATE_DEFAULT: TimeSliderState = {
  isOn: false,
  title: "Zeitreihe",
  wmsUrl: "",
  layers: [],
  styles: "",
  colorFields: [],
  colorFieldSets: [],
  colorFieldSetIndex: 0,
  frameScale: 1,
  intermediateValuesCount: 20,
  value: 0,
  max: 0,
  stepsPerUnit: 1,
  labels: [],
  isPlaying: false,
  speed: 1,
  opacity: 1,
  isBlending: false,
  panelOpen: false,
  permanent: false,
  isHidden: false,
};

/**
 * One colouring of a vector series, e.g. the same years painted by NDVI or by
 * MSI. The layer's dropdown picks the set (see `colorFieldSetControl` on the
 * slider's config); the slider keeps its step across the switch.
 */
export type ColorFieldSet = {
  /** the dropdown option that picks this set */
  id?: string;
  /** what the set is called, e.g. "NDVI" */
  label: string;
  /** one colour field per time step, as `TimeSeriesDefinition.colorFields` */
  colorFields: readonly string[];
  /** what the slider shows per step; the series' own labels when left out */
  labels?: readonly string[];
  /** legend images of this colouring; the series' own when left out */
  legend?: readonly string[];
};

/**
 * What a route or a workflow declares to run a series: the data and nothing
 * derived. `useTimeSeriesLauncher` turns it into channel state; the blending
 * unit and the slider range are computed there, since only the build knows
 * whether the caged interpolation is present.
 */
export type TimeSeriesDefinition = {
  /** what the layer-bar row and the ribbon call the series */
  title: string;
  /** base url, everything up to and including `?SERVICE=WMS` */
  wmsUrl: string;
  /** one WMS layer per time step, in order; empty for a vector series */
  layers: readonly string[];
  /**
   * A vector series instead of WMS layers: one colour field per time step, in
   * order. The 3D crowns are painted by the field of the step the slider stands
   * on (`setMapThreeColorField`), so `wmsUrl` and `layers` stay empty. Set, it
   * replaces `layers` as the step list.
   */
  colorFields?: readonly string[];
  /**
   * Alternative colourings of a vector series, picked in the layer's
   * dropdown. Set, the active set's `colorFields` replace the series' own.
   */
  colorFieldSets?: readonly ColorFieldSet[];
  /** index into `colorFieldSets` the series starts with. Default: 0 */
  initialColorFieldSet?: number;
  /**
   * Index into `colorFieldSets` picked outside the slider, i.e. in the layer's
   * dropdown (`getLayerLaunchedAddons`). Unlike `initialColorFieldSet` it also
   * switches a series that is already running, which keeps its step.
   */
  colorFieldSet?: number;
  /** what the slider shows per step, e.g. the elapsed time */
  labels: readonly string[];
  styles: string;
  /**
   * The fraction of their width and height the crossfade's frames are asked
   * of the WMS at; the layer stretches them back over the same ground. 0.5 is
   * a quarter of the pixels, and of the memory each decoded frame holds, at
   * half the sharpness, for a series whose full frames press on a show
   * machine's memory. A full-size variant of the same data is the same
   * definition without it. Only the caged crossfade uses it, see
   * `normalizeFrameScale`. Default: 1
   */
  frameScale?: number;
  /** sub-steps between two steps while blending. Default: 20 */
  intermediateValuesCount?: number;
  /** layer opacity, 0..1. Default: 1 */
  opacity?: number;
  /** whole step the slider starts on. Default: 0 */
  initialStep?: number;
  /**
   * Whether the series starts playing when it goes on the map. Default: false.
   * A display nobody operates (the outlet) shows a moving series only this way
   * or from its remote.
   */
  autoplay?: boolean;
  /**
   * What the row's info view says about the series. A workflow card's own
   * texts are used where the series brings none, see the workflow branch in
   * the geoportal's `resource-layer-updater`.
   */
  description?: string;
  metaDataText?: string;
  links?: { url: string; text: string }[];
  /**
   * Legend images. Left out, the series' own WMS is asked for one, see
   * `derivedSeriesLegend`.
   */
  legend?: readonly string[];
  /**
   * The series belongs to a layer of the stack, typically a style that
   * declares it in its `metadata.carmaConf.tools`: the host shows its controls
   * on that layer's button rather than in a row of their own, and the layer's
   * eye and ✕ are the series'. Set by `getLayerLaunchedAddons`.
   */
  permanent?: boolean;
  /**
   * The stack layer that launched the series. Its style's `timeSlider`
   * placeholder is where the series is drawn, and no other style's.
   */
  anchorLayerId?: string;
};

/**
 * The WMS's own legend for a series, as a single-element list.
 *
 * Every step of a series is the same data at a different time and shares one
 * style, so the first layer describes all of them. Returns nothing when the
 * series brought no style: GeoServer would answer with the layer's default,
 * which is not necessarily what is on the map.
 */
export const derivedSeriesLegend = (
  def: Pick<TimeSeriesDefinition, "wmsUrl" | "layers" | "styles">
): readonly string[] => {
  const layer = def.layers[0];
  if (!def.wmsUrl || !layer || !def.styles) {
    return [];
  }
  const separator = def.wmsUrl.includes("?") ? "&" : "?";
  return [
    `${def.wmsUrl}${separator}VERSION=1.1.1&REQUEST=GetLegendGraphic` +
      `&FORMAT=image%2Fpng&LAYER=${encodeURIComponent(layer)}` +
      `&STYLE=${encodeURIComponent(def.styles)}` +
      // GeoServer draws the swatch flush against its label; `dx` is the gap
      // between the two. `labelMargin` is ignored here, `dx` is not.
      `&LEGEND_OPTIONS=${encodeURIComponent("dx:8")}`,
  ];
};

/**
 * The nearest whole time step. The only positions the slider may *rest* on: a
 * blend between two steps is a transient for the eye during a drag or the
 * animation, not a state, since it shows data no simulation step ever produced.
 */
const snappedValue = (state: TimeSliderState, raw: number): number => {
  const unit = Math.max(state.stepsPerUnit, 1);
  const value = Math.round(raw / unit) * unit;
  return Math.max(0, Math.min(value, state.max));
};

/** `index` kept inside `sets`; 0 for a series without sets */
const clampSetIndex = (
  sets: readonly ColorFieldSet[],
  index: number | undefined
): number =>
  Math.min(Math.max(Math.round(index ?? 0), 0), Math.max(sets.length - 1, 0));

/**
 * The colouring on the map, or undefined for a series without sets. A channel
 * written before sets existed has none.
 */
export const activeColorFieldSet = (
  state: Pick<TimeSliderState, "colorFieldSets" | "colorFieldSetIndex">
): ColorFieldSet | undefined => {
  const sets = state.colorFieldSets ?? [];
  return sets.length > 0
    ? sets[clampSetIndex(sets, state.colorFieldSetIndex)]
    : undefined;
};

/** the set a launch puts on the map: the dropdown's pick, else the first one */
const definitionSetIndex = (def: TimeSeriesDefinition): number =>
  clampSetIndex(
    def.colorFieldSets ?? [],
    def.colorFieldSet ?? def.initialColorFieldSet
  );

/** whole time steps of a series, from the set it starts with when it has sets */
const definitionStepCount = (def: TimeSeriesDefinition): number => {
  const sets = def.colorFieldSets ?? [];
  const initialSet =
    sets.length > 0 ? sets[definitionSetIndex(def)] : undefined;
  if (initialSet?.colorFields.length) return initialSet.colorFields.length;
  if (def.colorFields?.length) return def.colorFields.length;
  return def.layers.length;
};

/**
 * A running series switched to another set, e.g. NDVI to MSI. It keeps its
 * step; a set with fewer steps clamps it to its last one.
 */
const withColorFieldSet = (
  state: TimeSliderState,
  colorFieldSetIndex: number
): TimeSliderState => {
  const sets = state.colorFieldSets ?? [];
  const stepCount =
    sets[colorFieldSetIndex]?.colorFields.length || state.colorFields.length;
  const max = Math.max(stepCount - 1, 0) * Math.max(state.stepsPerUnit, 1);
  return {
    ...state,
    colorFieldSetIndex,
    max,
    value: Math.min(state.value, max),
  };
};

const sameSeriesDefinition = (
  state: TimeSliderState,
  def: TimeSeriesDefinition
): boolean => {
  const colorFields = def.colorFields ?? [];
  return (
    state.title === def.title &&
    state.wmsUrl === def.wmsUrl &&
    state.styles === def.styles &&
    state.frameScale === normalizeFrameScale(def.frameScale) &&
    state.layers.length === def.layers.length &&
    state.layers.every((layer, index) => layer === def.layers[index]) &&
    (state.colorFields ?? []).length === colorFields.length &&
    (state.colorFields ?? []).every(
      (field, index) => field === colorFields[index]
    ) &&
    // small, plain data from a style or a card: JSON is a fair deep compare
    JSON.stringify(state.colorFieldSets ?? []) ===
      JSON.stringify(def.colorFieldSets ?? [])
  );
};

/**
 * One entry point for all three writers, so the row, the ribbon and the map
 * layer cannot drift. Session-only on purpose: the series a route declares is
 * config, not something a visitor picks, so there is nothing worth restoring.
 */
export const useTimeSliderActions = () => {
  const [sessionState, setSessionState] = useAddonState("timeSeries");
  const state = sessionState ?? TIME_SLIDER_STATE_DEFAULT;

  const setState = useCallback(
    (updater: (previous: TimeSliderState) => TimeSliderState) =>
      setSessionState((previous) =>
        updater(previous ?? TIME_SLIDER_STATE_DEFAULT)
      ),
    [setSessionState]
  );

  const setOn = useCallback(
    (next: boolean) =>
      setState((previous) =>
        previous.isOn === next
          ? previous
          : {
              ...previous,
              isOn: next,
              // stopping the animation with it, so switching back on does not
              // resume something the user cannot see running; and parking the
              // position on a whole step, so it does not come back mid-blend
              isPlaying: next && previous.isPlaying,
              value: next
                ? previous.value
                : snappedValue(previous, previous.value),
            }
      ),
    [setState]
  );

  const toggle = useCallback(
    () => setState((previous) => ({ ...previous, isOn: !previous.isOn })),
    [setState]
  );

  const setValue = useCallback(
    (next: number) =>
      setState((previous) => {
        const value = Math.max(0, Math.min(Math.round(next), previous.max));
        return previous.value === value ? previous : { ...previous, value };
      }),
    [setState]
  );

  /** one whole time step in either direction, from the ribbon's chevrons */
  const stepBy = useCallback(
    (steps: number) =>
      setState((previous) => {
        const stepIndex = Math.round(previous.value / previous.stepsPerUnit);
        const value = Math.max(
          0,
          Math.min((stepIndex + steps) * previous.stepsPerUnit, previous.max)
        );
        return previous.value === value ? previous : { ...previous, value };
      }),
    [setState]
  );

  const setPlaying = useCallback(
    (next: boolean) =>
      setState((previous) =>
        previous.isPlaying === next
          ? previous
          : {
              ...previous,
              isPlaying: next,
              // stopping between two steps is not a state; see `snappedValue`
              value: next
                ? previous.value
                : snappedValue(previous, previous.value),
            }
      ),
    [setState]
  );

  const togglePlay = useCallback(
    () =>
      setState((previous) => ({
        ...previous,
        isPlaying: !previous.isPlaying,
        value: previous.isPlaying
          ? snappedValue(previous, previous.value)
          : previous.value,
      })),
    [setState]
  );

  /** where a released drag lands: the whole step nearest to `raw` */
  const snapValue = useCallback(
    (raw: number) =>
      setState((previous) => {
        const value = snappedValue(previous, raw);
        return previous.value === value ? previous : { ...previous, value };
      }),
    [setState]
  );

  const setSpeed = useCallback(
    (next: number) =>
      setState((previous) =>
        previous.speed === next ? previous : { ...previous, speed: next }
      ),
    [setState]
  );

  const setOpacity = useCallback(
    (next: number) =>
      setState((previous) => {
        const opacity = Math.max(0, Math.min(next, 1));
        return previous.opacity === opacity
          ? previous
          : { ...previous, opacity };
      }),
    [setState]
  );

  /** written by the app-side row hook, which is where the panel state lives */
  const setPanelOpen = useCallback(
    (next: boolean) =>
      setState((previous) =>
        previous.panelOpen === next
          ? previous
          : { ...previous, panelOpen: next }
      ),
    [setState]
  );

  const setHidden = useCallback(
    (next: boolean) =>
      setState((previous) =>
        previous.isHidden === next ? previous : { ...previous, isHidden: next }
      ),
    [setState]
  );

  const setLoaded = useCallback(
    (next: number) =>
      setState((previous) =>
        previous.loaded === next ? previous : { ...previous, loaded: next }
      ),
    [setState]
  );

  /** written by the engine only, see `clockReady` */
  const setFrameGate = useCallback(
    (failed: number, clockReady: boolean) =>
      setState((previous) =>
        previous.failed === failed && previous.clockReady === clockReady
          ? previous
          : { ...previous, failed, clockReady }
      ),
    [setState]
  );

  // the active colouring stands in for the series' own fields, labels and
  // legend; a channel written before vector series existed has no fields
  const colorFieldSets = state.colorFieldSets ?? [];
  const colorFieldSetIndex = clampSetIndex(
    colorFieldSets,
    state.colorFieldSetIndex
  );
  const activeSet = activeColorFieldSet(state);
  const colorFields = activeSet?.colorFields ?? state.colorFields ?? [];
  const labels = activeSet?.labels ?? state.labels;
  const legend = activeSet?.legend ?? state.legend;

  const total = labels.length;
  const stepIndex = Math.min(
    Math.round(state.value / Math.max(state.stepsPerUnit, 1)),
    Math.max(total - 1, 0)
  );
  const label = labels[stepIndex] ?? `Schritt ${stepIndex + 1}`;

  return {
    ...state,
    colorFields,
    labels,
    legend,
    /**
     * The series' own fields and labels, under the active set. What the row
     * persists, so a restored row is the same series as the launched one.
     */
    baseColorFields: state.colorFields ?? [],
    baseLabels: state.labels,
    colorFieldSets,
    colorFieldSetIndex,
    /** how many time steps the series has */
    total,
    /** the step the position is nearest to */
    stepIndex,
    /** that step's label, or its number when the series brought none */
    label,
    setOn,
    toggle,
    setValue,
    snapValue,
    stepBy,
    setPlaying,
    togglePlay,
    setSpeed,
    setOpacity,
    setPanelOpen,
    setHidden,
    setLoaded,
    setFrameGate,
  };
};

/**
 * Launches a `TimeSeriesDefinition` into the `timeSeries` channel.
 *
 * This is the configuration mechanism: the engine (`TimeSlider`) runs whatever
 * series the channel holds, and this hook is the only writer of a series. A
 * route with a full config uses `startSeries` at mount; a workflow card uses
 * `toggleSeries` on click, so the same card switches the series on and off.
 *
 * The derived fields are computed here because only the build knows whether
 * the caged interpolation is present: with cage the slider counts in
 * sub-steps, without it in whole steps.
 */
export const useTimeSeriesLauncher = () => {
  const [sessionState, setSessionState] = useAddonState("timeSeries");
  const isBlending = useIsCagedAvailable();

  const setState = useCallback(
    (updater: (previous: TimeSliderState) => TimeSliderState) =>
      setSessionState((previous) =>
        updater(previous ?? TIME_SLIDER_STATE_DEFAULT)
      ),
    [setSessionState]
  );

  const launchedState = useCallback(
    (previous: TimeSliderState, def: TimeSeriesDefinition): TimeSliderState => {
      const intermediateValuesCount = Math.max(
        1,
        Math.round(def.intermediateValuesCount ?? 20)
      );
      const stepsPerUnit = isBlending ? intermediateValuesCount : 1;
      const stepCount = definitionStepCount(def);
      const max = Math.max(stepCount - 1, 0) * stepsPerUnit;
      const colorFieldSets = def.colorFieldSets ?? [];
      // what the info view shows: not part of the series' identity, so it is
      // refreshed even when the series itself is already in the channel
      const info = {
        description: def.description,
        metaDataText: def.metaDataText,
        links: def.links,
        legend: def.legend,
        // who owns the series: a style dropped in while a card runs the same
        // series takes it over
        permanent: def.permanent ?? false,
        anchorLayerId: def.anchorLayerId,
      };
      if (
        sameSeriesDefinition(previous, def) &&
        previous.stepsPerUnit === stepsPerUnit
      ) {
        // the series is already in the channel; keep its position and settings.
        // Coming back on, it plays again if it plays by itself, since going
        // off stopped it. A pick in the layer's dropdown switches its set.
        const isPlaying = previous.isOn
          ? previous.isPlaying
          : def.autoplay ?? false;
        const pickedSet =
          def.colorFieldSet === undefined
            ? undefined
            : clampSetIndex(colorFieldSets, def.colorFieldSet);
        const switchesSet =
          pickedSet !== undefined && pickedSet !== previous.colorFieldSetIndex;
        const unchanged =
          previous.isOn &&
          !switchesSet &&
          previous.description === info.description &&
          previous.metaDataText === info.metaDataText &&
          previous.links === info.links &&
          previous.legend === info.legend &&
          previous.permanent === info.permanent &&
          previous.anchorLayerId === info.anchorLayerId;
        if (unchanged) return previous;
        const next = { ...previous, ...info, isOn: true, isPlaying };
        return switchesSet ? withColorFieldSet(next, pickedSet) : next;
      }
      return {
        ...TIME_SLIDER_STATE_DEFAULT,
        title: def.title,
        wmsUrl: def.wmsUrl,
        layers: def.layers,
        colorFields: def.colorFields ?? [],
        colorFieldSets,
        colorFieldSetIndex: definitionSetIndex(def),
        labels: def.labels,
        styles: def.styles,
        frameScale: normalizeFrameScale(def.frameScale),
        intermediateValuesCount,
        stepsPerUnit,
        max,
        isBlending,
        opacity: def.opacity ?? 1,
        value: Math.min(
          Math.max(0, Math.round(def.initialStep ?? 0)) * stepsPerUnit,
          max
        ),
        isOn: true,
        isPlaying: def.autoplay ?? false,
        // the ribbon's visibility is the host's fact, not the series'
        panelOpen: previous.panelOpen,
        // so is the eye, which a new series from the same layer keeps
        isHidden: previous.isHidden,
        ...info,
      };
    },
    [isBlending]
  );

  const startSeries = useCallback(
    (def: TimeSeriesDefinition) =>
      setState((previous) => launchedState(previous, def)),
    [setState, launchedState]
  );

  /** the same, but a second launch of the running series switches it off */
  const toggleSeries = useCallback(
    (def: TimeSeriesDefinition) =>
      setState((previous) =>
        sameSeriesDefinition(previous, def) && previous.isOn
          ? {
              ...previous,
              isOn: false,
              isPlaying: false,
              value: snappedValue(previous, previous.value),
            }
          : launchedState(previous, def)
      ),
    [setState, launchedState]
  );

  /**
   * Whether this series is the one the channel currently runs. What the
   * workflow card that launched it shows on its button, so a card that is on
   * the map offers to remove it rather than to add it again.
   */
  const isSeriesRunning = useCallback(
    (def: TimeSeriesDefinition): boolean => {
      const state = sessionState ?? TIME_SLIDER_STATE_DEFAULT;
      return state.isOn && sameSeriesDefinition(state, def);
    },
    [sessionState]
  );

  return { startSeries, toggleSeries, isSeriesRunning };
};
