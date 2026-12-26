import {
  getAddonKind,
  resolveAddonEntries,
  type AddonEntry,
  type ResolvedAddon,
} from "./registry";
import { VEHICLE_ANIMATION_LAYER_ID } from "../addons/VehicleAnimation/vehicle-layer-row";
import {
  FLOW_FIELD_LAYER_ID,
  getFlowFieldRowSeed,
} from "../addons/FlowField/flowfield-layer-row";
import { hasFlowFieldSource } from "../addons/FlowField/flowfield-actions";
import { TIME_SLIDER_LAYER_ID } from "../addons/TimeSlider/timeslider-layer-row";
import { pickColorFieldSet } from "../addons/TimeSlider/color-field-set-pick";
import { SHADOW_TEXTURE_LAYER_ID } from "../addons/ShadowTexture/shadow-texture-layer";

/** where a flow field launched from a handed-over row keeps its state */
const LAUNCHED_FLOW_FIELD_STORAGE_KEY = "carma::flowFieldState::launched";

/** the part of a layer stack entry this reads */
type LaunchingLayer = {
  id: string;
  visible?: boolean;
  opacity?: number;
  tools?: unknown;
  /** the layer's dropdowns and what is chosen in them, see `pickColorFieldSet` */
  dynamicStyling?: unknown;
  dynamicStylingSelection?: unknown;
};

type VehicleAnimationEntry = Extract<
  ResolvedAddon,
  { kind: "vehicleAnimation" }
>;

const isVehicleAnimationEntry = (
  entry: ResolvedAddon
): entry is VehicleAnimationEntry => entry.kind === "vehicleAnimation";

type FlowFieldEntry = Extract<ResolvedAddon, { kind: "flowField" }>;

const isFlowFieldEntry = (entry: ResolvedAddon): entry is FlowFieldEntry =>
  entry.kind === "flowField";

type TimeSliderEntry = Extract<ResolvedAddon, { kind: "timeSlider" }>;

const isTimeSliderEntry = (entry: ResolvedAddon): entry is TimeSliderEntry =>
  entry.kind === "timeSlider";

type TrafficAnimationEntry = Extract<
  ResolvedAddon,
  { kind: "trafficAnimation" }
>;

const isTrafficAnimationEntry = (
  entry: ResolvedAddon
): entry is TrafficAnimationEntry => entry.kind === "trafficAnimation";

type ShadowTextureEntry = Extract<ResolvedAddon, { kind: "shadowTexture" }>;

const isShadowTextureEntry = (
  entry: ResolvedAddon
): entry is ShadowTextureEntry => entry.kind === "shadowTexture";

/** An engine a layer in the stack launches, and the layer that launches it. */
export type LayerLaunchedAddon = {
  layerId: string;
  /** the layer's own eye; a hidden layer keeps its engine, which hides with it */
  visible: boolean;
  entry: AddonEntry;
};

/**
 * The engines the layer stack launches. A layer whose tools carry a complete
 * `vehicleAnimation` config, typically a style that declares it in its
 * `metadata.carmaConf.tools`, puts that service on the map for as long as the
 * layer is in the stack, on any route, without the route knowing about it.
 *
 * The engine holds one animation at a time, so the topmost such layer wins.
 * The engine's own row is skipped: it carries the running service in its tools
 * to survive a reload, and reading it back here would make it its own launcher.
 * `includeEngineRow` reads it anyway, for a host that never writes the row, e.g.
 * a display that only renders the stacks a remote hands it: there the row is
 * the only thing that says the service is on. Such a host also launches the
 * flow field from its row (`__flowField__`), which carries its scenario the
 * same way.
 *
 * The flow field is launched the same way as the fleet: by a layer whose tools
 * carry a `flowField` with its `scenario` and a `service` or a `preload`, the
 * topmost such layer winning. It also learns which layer that is (`anchorLayerId`), since the
 * layer's style says where in the layer order the particles are drawn, see
 * `style-slot.ts`.
 *
 * A time series likewise: a layer whose tools carry a `timeSlider` with its
 * `wmsUrl` and `layers`, or with its `colorFields` for a vector series, runs
 * that series, anchored to the layer the same way. A vector series with
 * `colorFieldSets` shows the set the layer's dropdown picks, see
 * `pickColorFieldSet`.
 *
 * And the shadow texture: a layer whose tools carry a `shadowTexture` with its
 * `assetBaseUrl` switches the shadows on, drawn at the layer's `shadowTexture`
 * slot.
 *
 * And the traffic: a layer whose tools carry a `trafficAnimation` with its
 * `networkUrl` runs it, drawn at the layer's `trafficAnimation` slot. It has
 * no row of its own: its readout rides on the launching layer's button like
 * a `permanent` engine's controls (`traffic-layer-row.tsx`). The layer's eye
 * and opacity go into its config.
 *
 * `permanent`: the layer is the face of the service. A host shows the engine's
 * controls on the layer's own button rather than in a row of their own, so no
 * second ✕ can switch the fleet off under a layer that stays on the map, and
 * the engine claims the channel back when a workflow card borrowed it.
 */
export const getLayerLaunchedAddons = (
  layers: readonly LaunchingLayer[],
  { includeEngineRow = false }: { includeEngineRow?: boolean } = {}
): LayerLaunchedAddon[] => {
  let vehicle: LayerLaunchedAddon | undefined;
  let flowField: LayerLaunchedAddon | undefined;
  let timeSlider: LayerLaunchedAddon | undefined;
  let shadowTexture: LayerLaunchedAddon | undefined;
  let traffic: LayerLaunchedAddon | undefined;
  for (const layer of layers) {
    if (layer.id === FLOW_FIELD_LAYER_ID) {
      const seed = includeEngineRow ? getFlowFieldRowSeed(layer) : undefined;
      if (seed) {
        flowField = {
          layerId: layer.id,
          visible: layer.visible !== false,
          entry: {
            addon: "flowField",
            config: {
              ...seed,
              startEnabled: true,
              // the stack is what brings it back, so the visitor's own launch
              // on another route of this origin must not be overwritten
              storageKey: LAUNCHED_FLOW_FIELD_STORAGE_KEY,
            },
          },
        };
      }
      continue;
    }
    if (
      (layer.id === VEHICLE_ANIMATION_LAYER_ID && !includeEngineRow) ||
      // the series' own row carries it to survive a reload and is relaunched
      // by its row hook, not from here
      layer.id === TIME_SLIDER_LAYER_ID ||
      // the shadow row carries the route's own addon, which is on already
      layer.id === SHADOW_TEXTURE_LAYER_ID ||
      !Array.isArray(layer.tools)
    ) {
      continue;
    }
    const tools = resolveAddonEntries(layer.tools as AddonEntry[]);
    const flowTool = tools.find(isFlowFieldEntry);
    if (flowTool?.config?.scenario && hasFlowFieldSource(flowTool.config)) {
      flowField = {
        layerId: layer.id,
        visible: layer.visible !== false,
        entry: {
          addon: "flowField",
          config: {
            ...flowTool.config,
            startEnabled: true,
            permanent: true,
            anchorLayerId: layer.id,
            storageKey: LAUNCHED_FLOW_FIELD_STORAGE_KEY,
          },
        },
      };
    }
    const seriesTool = tools.find(isTimeSliderEntry);
    const hasWmsSeries = Boolean(
      seriesTool?.config?.wmsUrl && seriesTool.config.layers?.length
    );
    const hasVectorSeries =
      (seriesTool?.config?.colorFields?.length ?? 0) > 0 ||
      (seriesTool?.config?.colorFieldSets?.length ?? 0) > 0;
    if (seriesTool && (hasWmsSeries || hasVectorSeries)) {
      const colorFieldSet = pickColorFieldSet(
        layer,
        seriesTool.config?.colorFieldSetControl,
        seriesTool.config?.colorFieldSets
      );
      timeSlider = {
        layerId: layer.id,
        visible: layer.visible !== false,
        entry: {
          addon: "timeSlider",
          config: {
            ...seriesTool.config,
            ...(colorFieldSet === undefined ? {} : { colorFieldSet }),
            startEnabled: true,
            permanent: true,
            anchorLayerId: layer.id,
          },
        },
      };
    }
    const shadowTool = tools.find(isShadowTextureEntry);
    if (shadowTool?.config?.assetBaseUrl) {
      shadowTexture = {
        layerId: layer.id,
        visible: layer.visible !== false,
        entry: {
          addon: "shadowTexture",
          config: {
            ...shadowTool.config,
            startEnabled: true,
            permanent: true,
            anchorLayerId: layer.id,
          },
        },
      };
    }
    const trafficTool = tools.find(isTrafficAnimationEntry);
    if (trafficTool?.config?.networkUrl) {
      const visible = layer.visible !== false;
      traffic = {
        layerId: layer.id,
        visible,
        entry: {
          addon: "trafficAnimation",
          config: {
            ...trafficTool.config,
            hidden: !visible,
            opacity: layer.opacity ?? 1,
            anchorLayerId: layer.id,
          },
        },
      };
    }
    const tool = tools.find(isVehicleAnimationEntry);
    if (!tool?.config?.trackUrl) {
      continue;
    }
    vehicle = {
      layerId: layer.id,
      visible: layer.visible !== false,
      entry: {
        addon: "vehicleAnimation",
        config: {
          ...tool.config,
          startEnabled: true,
          permanent: true,
          anchorLayerId: layer.id,
        },
      },
    };
  }
  return [vehicle, flowField, timeSlider, shadowTexture, traffic].filter(
    (launched): launched is LayerLaunchedAddon => launched !== undefined
  );
};

/**
 * `next` with every entry whose content equals one in `previous` replaced by
 * that earlier object. A host rebuilds all launched entries whenever one of
 * them changes; an engine whose own entry did not change must get the same
 * object back, or its config's arrays read as new and it restarts. The
 * Schwebebahn fleet then rebuilds, which blocks the page for seconds, only
 * because a dropped style launched a time slider next to it.
 */
export const keepUnchangedLaunchedEntries = (
  previous: readonly AddonEntry[],
  next: readonly AddonEntry[]
): AddonEntry[] => {
  const byContent = new Map(
    previous.map((entry) => [JSON.stringify(entry), entry] as const)
  );
  return next.map((entry) => byContent.get(JSON.stringify(entry)) ?? entry);
};

/**
 * The route's addon list with the layer-launched engines in it. A launched
 * engine replaces the route's entry of the same kind, the precedence a route
 * already has over the app's defaults: the layer is the more specific
 * declaration. The engine then starts from its config at mount and its
 * teardown takes the service off again once the layer leaves the stack.
 */
export const withLayerLaunchedAddons = (
  addons: AddonEntry[] | undefined,
  launched: readonly AddonEntry[]
): AddonEntry[] | undefined => {
  if (!launched.length) {
    return addons;
  }
  const kinds = new Set(launched.map(getAddonKind));
  return [
    ...(addons ?? []).filter((addon) => !kinds.has(getAddonKind(addon))),
    ...launched,
  ];
};
