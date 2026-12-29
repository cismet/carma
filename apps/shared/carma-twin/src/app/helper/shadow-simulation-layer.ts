import {
  applyAddonOverrides,
  resolveAddonEntries,
  type AddonEntry,
  type AddonOverridesState,
  type ResolvedAddon,
} from "@carma-mapping/addons";
import type { Layer } from "@carma-mapping/layers";

export const SHADOW_SIMULATION_LAYER_ID = "__shadow_simulation__";

type ShadowSimulationAddon = Extract<
  ResolvedAddon,
  { kind: "shadowSimulation" }
>;

export const resolveShadowSimulationAddon = (
  routeAddons: readonly AddonEntry[] | undefined,
  overrides: AddonOverridesState | undefined
): ShadowSimulationAddon | null =>
  applyAddonOverrides(resolveAddonEntries(routeAddons), overrides).find(
    (entry): entry is ShadowSimulationAddon => entry.kind === "shadowSimulation"
  ) ?? null;

export const createShadowSimulationLayer = (
  addon: ShadowSimulationAddon | null,
  visible: boolean
): Layer | null =>
  addon
    ? {
        id: SHADOW_SIMULATION_LAYER_ID,
        title: "Schatten",
        description:
          "Inhalt: Schattenwurf der Gebäude und anderen Objekte in der 3D-Ansicht für einen wählbaren Tag und eine wählbare Uhrzeit. Der Sonnenstand wird für die Kartenmitte berechnet. " +
          "Nutzung: Datum und Uhrzeit stellen Sie über die Zeitangabe am Schatten-Layer in der Layerleiste ein, dort lässt sich auch der Tagesverlauf abspielen. Der Regler Intensität bestimmt, wie dunkel die Schatten gezeichnet werden.",
        type: "object",
        icon: "shadow-simulation",
        iconColor: "#d97706",
        visible,
        pinned: "last",
        tools: [addon],
      }
    : null;
