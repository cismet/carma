import { afterEach, describe, expect, it } from "vitest";

import { carma, registerApiFunctions } from "@carma-api";

import type { FloodRange } from "./flood-actions";
import { createFloodFunctions } from "./flood-functions";

let remove: (() => void) | undefined;

afterEach(() => {
  remove?.();
});

/** a flood that reads its ground a moment after it is switched on */
const registerFlood = (ground: FloodRange) => {
  const state = {
    isOn: false,
    title: "Hochwasser",
    level: null as number | null,
    range: null as FloodRange | null,
    opacity: 1,
    isLoading: false,
  };
  const flood = () => ({
    ...state,
    setOn: (next: boolean) => {
      state.isOn = next;
      if (next) {
        setTimeout(() => {
          state.isLoading = true;
        }, 50);
        setTimeout(() => {
          state.isLoading = false;
          state.range = ground;
          state.level ??= ground[0] + 2;
        }, 300);
      }
    },
    setLevel: (next: number) => {
      const [min, max] = state.range ?? [-Infinity, Infinity];
      state.level = Math.min(max, Math.max(min, next));
    },
    setOpacity: (next: number) => {
      state.opacity = next;
    },
  });
  remove = registerApiFunctions(
    createFloodFunctions({ flood, hasMap: () => true })
  );
};

describe("floodSimulation.set", () => {
  it("answers with the level once the ground is read", async () => {
    registerFlood([140, 350]);
    await expect(
      carma.call("floodSimulation.set", { enabled: true })
    ).resolves.toMatchObject({
      enabled: true,
      level: 142,
      ground: { min: 140, max: 350 },
      loading: false,
    });
  });

  it("holds the level to the ground of the new view", async () => {
    registerFlood([140, 350]);
    await expect(
      carma.call("floodSimulation.set", { enabled: true, level: 90 })
    ).resolves.toMatchObject({ level: 140 });
  });

  it("does not wait for ground when it goes off", async () => {
    registerFlood([140, 350]);
    await expect(
      carma.call("floodSimulation.set", { enabled: false, opacity: 0.5 })
    ).resolves.toMatchObject({ enabled: false, level: null, opacity: 0.5 });
  });
});
