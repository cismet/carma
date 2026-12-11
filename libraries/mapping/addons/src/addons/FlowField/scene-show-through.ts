import type { SharedThreeSceneRuntime } from "@carma-mapping/engines/maplibre";

/** What the rule below needs of a runtime in the shared scene. */
export type CoveringRuntime = Pick<
  SharedThreeSceneRuntime,
  "getOpacity" | "renderAsOverlay"
> & { root: { visible: boolean } };

/**
 * How much of a particle is to show where the scene covers it, 0..1.
 *
 * A translucent tileset writes full depth, so the depth test hides a
 * particle behind a wall at 5 % opacity as completely as behind an opaque
 * one. The particle layer therefore draws its covered part a second time,
 * at the share of its alpha that the covering surface lets through.
 *
 * Which surface covers a given pixel is not known, only the opacity of each
 * tileset. The most opaque one decides: with one tileset, or several at the
 * same opacity, that is exact, and with an opaque tileset next to a
 * translucent one nothing shows through, so a particle never shines through
 * a solid building. Runtimes that report no opacity (terrain, overlays) are
 * left out; behind a translucent tileset a particle that is in fact hidden
 * by such a surface shows as well.
 */
export const sceneShowThrough = (
  runtimes: readonly CoveringRuntime[]
): number => {
  let covering: number | null = null;
  for (const runtime of runtimes) {
    if (runtime.renderAsOverlay || !runtime.root.visible) continue;
    const opacity = runtime.getOpacity?.();
    if (opacity === undefined || !Number.isFinite(opacity)) continue;
    covering = Math.max(covering ?? 0, opacity);
  }
  if (covering === null) return 0;
  return 1 - Math.min(1, Math.max(0, covering));
};
