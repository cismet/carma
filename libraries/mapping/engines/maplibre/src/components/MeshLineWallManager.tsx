import { useEffect } from "react";

import { useLibreContext } from "../contexts/LibreContext";
import { startMeshLineWalls } from "../lib/runtime/integrations/mesh-line-wall-runtime";

// ─────────────────────────────────────────────────────────────
//  MeshLineWallManager: stands line layers marked
//  `carma:meshLine: "wall"` up as walls in the 3D view, see
//  mesh-line-wall-runtime.ts. Idle while no style asks for one.
// ─────────────────────────────────────────────────────────────

function mapIsUsable(map: unknown): boolean {
  const candidate = map as { _removed?: boolean; style?: unknown } | null;
  return !!candidate && !candidate._removed && !!candidate.style;
}

export function MeshLineWallManager() {
  const { map } = useLibreContext();
  useEffect(() => {
    if (!map || !mapIsUsable(map)) return;
    const walls = startMeshLineWalls(map);
    return () => walls.dispose();
  }, [map]);
  return null;
}

export default MeshLineWallManager;
