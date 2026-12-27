import { defineApiFunction, type ApiFunction } from "@carma-api";

import { sleep, waitUntil } from "../../lib/wait-until";
import type { useFloodActions } from "./flood-actions";
import { floodApi, type FloodReport } from "./flood-api";

type FloodActions = Pick<
  ReturnType<typeof useFloodActions>,
  | "isOn"
  | "title"
  | "level"
  | "range"
  | "opacity"
  | "isLoading"
  | "setOn"
  | "setLevel"
  | "setOpacity"
>;

export type FloodFunctionDeps = {
  /** the flood as the latest render has it */
  flood: () => FloodActions;
  hasMap: () => boolean;
};

/** the elevation tiles of a view, on a slow line */
const GROUND_PATIENCE_MS = 12_000;
/** loading starts a render after the switch, so one quiet moment is not enough */
const GROUND_STEADY_MS = 500;
/** what was set is in the state with the next render */
const RENDER_MS = 100;

const toDecimetre = (metres: number) => Math.round(metres * 10) / 10;

const reportOf = ({
  isOn,
  title,
  level,
  range,
  opacity,
  isLoading,
}: FloodActions): FloodReport => ({
  enabled: isOn,
  title,
  level,
  ground: range && { min: toDecimetre(range[0]), max: toDecimetre(range[1]) },
  opacity,
  loading: isLoading,
});

/** The code behind `flood-api.ts`. */
export const createFloodFunctions = ({
  flood,
  hasMap,
}: FloodFunctionDeps): ApiFunction[] =>
  [
    defineApiFunction({
      ...floodApi.getState,
      isAvailable: hasMap,
      run: () => reportOf(flood()),
    }),
    defineApiFunction({
      ...floodApi.set,
      isAvailable: hasMap,
      run: async ({ enabled, level, opacity }) => {
        if (enabled !== undefined) {
          flood().setOn(enabled);
        }
        if (enabled ?? flood().isOn) {
          // the level is held to the ground in view, so that comes first
          await waitUntil(
            () => {
              const { isOn, isLoading, range } = flood();
              return isOn && !isLoading && range !== null;
            },
            { patienceMs: GROUND_PATIENCE_MS, steadyMs: GROUND_STEADY_MS }
          );
        }
        if (level !== undefined) {
          flood().setLevel(level);
        }
        if (opacity !== undefined) {
          flood().setOpacity(opacity);
        }
        await sleep(RENDER_MS);
        return reportOf(flood());
      },
    }),
  ] satisfies ApiFunction[];
