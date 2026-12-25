import type { StyleSpecification } from "maplibre-gl";

/**
 * Layer metadata key: this flat layer is the ground beneath a 3D mesh. It
 * shows wherever the mesh has no surface (its edge, a gap between two meshes,
 * tiles still loading) and never on the mesh itself.
 */
export const MESH_GROUND_METADATA_KEY = "carma:meshGround";

export const isMeshGroundLayer = (layer: { metadata?: unknown }): boolean =>
  (layer.metadata as Record<string, unknown> | undefined)?.[
    MESH_GROUND_METADATA_KEY
  ] === true;

/** Declare every layer of a style as ground beneath the 3D meshes. */
export const markMeshGroundStyle = (
  style: StyleSpecification
): StyleSpecification => ({
  ...style,
  layers: style.layers.map((layer) => ({
    ...layer,
    metadata: {
      ...(layer.metadata as Record<string, unknown> | undefined),
      [MESH_GROUND_METADATA_KEY]: true,
    },
  })),
});

/**
 * The style url a mesh style names as its ground,
 * `metadata.carmaConf["3d"].ground`. Which ground fits depends on the mesh:
 * its colours come from the same aerial images.
 */
export const getMeshGroundStyleUrl = (style: unknown): string | undefined => {
  const ground = (
    style as {
      metadata?: { carmaConf?: { "3d"?: { ground?: unknown } } };
    } | null
  )?.metadata?.carmaConf?.["3d"]?.ground;
  return typeof ground === "string" && ground.length > 0 ? ground : undefined;
};
