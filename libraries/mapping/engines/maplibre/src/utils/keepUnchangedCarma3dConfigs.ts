import type { Carma3dConfig } from "@carma-mapping/engines/threejs";

/**
 * The newly detected configs, each replaced by its previous object where the
 * content is the same. A 3D layer sets itself up again whenever its config
 * object changes; a style change that leaves the config alone must not do
 * that. Returns `previous` itself when nothing changed at all.
 */
export const keepUnchangedCarma3dConfigs = (
  previous: readonly Carma3dConfig[],
  next: Carma3dConfig[]
): Carma3dConfig[] => {
  const previousBySource = new Map(
    previous.map((config) => [config.sourceId, config])
  );
  const kept = next.map((config) => {
    const before = previousBySource.get(config.sourceId);
    return before && JSON.stringify(before) === JSON.stringify(config)
      ? before
      : config;
  });
  return kept.length === previous.length &&
    kept.every((config, index) => config === previous[index])
    ? (previous as Carma3dConfig[])
    : kept;
};
