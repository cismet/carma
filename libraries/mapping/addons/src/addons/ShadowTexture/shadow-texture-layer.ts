import type { Layer } from "@carma-mapping/layers";

import {
  applyAddonOverrides,
  type AddonOverridesState,
} from "../../lib/addon-overrides";
import {
  resolveAddonEntries,
  type AddonEntry,
  type ResolvedAddon,
} from "../../lib/registry";

export const SHADOW_TEXTURE_LAYER_ID = "__shadow_texture__";

type ShadowTextureAddon = Extract<ResolvedAddon, { kind: "shadowTexture" }>;

export const resolveShadowTextureAddon = (
  routeAddons: readonly AddonEntry[] | undefined,
  overrides: AddonOverridesState | undefined
): ShadowTextureAddon | null =>
  applyAddonOverrides(resolveAddonEntries(routeAddons), overrides).find(
    (entry): entry is ShadowTextureAddon => entry.kind === "shadowTexture"
  ) ?? null;

export const createShadowTextureLayer = (
  addon: ShadowTextureAddon | null,
  visible: boolean
): Layer | null =>
  addon
    ? {
        id: SHADOW_TEXTURE_LAYER_ID,
        title: "Schatten",
        description:
          "Inhalt: Schatten von 3D-Modellen auf der 2D-Karte für einen wählbaren Tag und eine wählbare Uhrzeit. " +
          "Nutzung: Datum und Uhrzeit stellen Sie über die Zeitangabe am Schatten-Layer in der Layerleiste ein, dort lässt sich auch der Tagesverlauf abspielen.",
        type: "object",
        icon: "shadow-simulation",
        iconColor: "#d97706",
        visible,
        pinned: "last",
        tools: [addon],
      }
    : null;
