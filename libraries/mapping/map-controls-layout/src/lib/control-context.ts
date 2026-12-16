import { createContext, useContext } from "react";
import type { ControlBoxes } from "./control-boxes";
import type { ControlRegistry } from "./control-registry";

export interface ControlContextType {
  registry: ControlRegistry;
  boxes: ControlBoxes;
  addCanvas: () => void;
  removeCanvas: () => void;
}

export const ControlContext = createContext<ControlContextType | undefined>(
  undefined
);

export function useControlContext() {
  const context = useContext(ControlContext);
  if (!context) {
    throw new Error("useControlContext must be used within a ControlProvider");
  }
  return context;
}

/**
 * Where the controls of the surrounding layout are drawn on screen, for
 * things over the map that have to stay clear of them; null outside a
 * `ControlLayout`.
 */
export function useControlBoxes(): ControlBoxes | null {
  return useContext(ControlContext)?.boxes ?? null;
}
