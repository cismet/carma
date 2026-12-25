import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  carma,
  coreApiFunctions,
  declareApiFunctions,
  defineApiFunction,
  registerApiFunctions,
} from "@carma-api";

import { floodApi } from "../addons/FloodSimulation/flood-api";
import { ADDON_API, addonApiFunctions } from "./addon-api";
import type { AddonControl, AddonControlRow } from "./addon-control";
import { createAddonControlFunctions } from "./addon-control-functions";

const row = (over: Partial<AddonControlRow>): AddonControlRow => ({
  kind: "floodSimulation",
  name: "Hochwasser",
  description: "Flutet das Gelände.",
  declared: false,
  mounted: false,
  ...over,
});

/** an addon control that notes how it was called */
const fakeAddons = (current: AddonControlRow, onSet?: () => void) => {
  const calls: unknown[][] = [];
  const control: AddonControl = {
    rows: () => [current],
    set: (...args) => {
      calls.push(args);
      onSet?.();
      return { ok: true, row: { ...current, mounted: args[1] }, needs: [] };
    },
  };
  return { control, calls };
};

const removers: (() => void)[] = [];

const register = (control: AddonControl) => {
  removers.push(
    registerApiFunctions(createAddonControlFunctions(() => control))
  );
};

/** what the flood addon does when it mounts */
const mountFlood = () => {
  removers.push(
    registerApiFunctions(
      Object.values(floodApi).map((description) =>
        defineApiFunction({
          ...description,
          run: () => ({
            enabled: false,
            title: "Hochwasser",
            level: null,
            ground: null,
            opacity: 1,
            loading: false,
          }),
        })
      )
    )
  );
};

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  declareApiFunctions(addonApiFunctions);
});

afterEach(() => {
  removers.splice(0).forEach((remove) => remove());
  vi.unstubAllGlobals();
});

describe("the addons' functions", () => {
  it("have names of their own, with the addon that brings them", () => {
    const names = [...coreApiFunctions, ...addonApiFunctions].map(
      ({ name }) => name
    );
    expect(new Set(names).size).toBe(names.length);
    for (const [addon, functions] of Object.entries(ADDON_API)) {
      for (const { name } of functions) {
        expect(addonApiFunctions).toContainEqual(
          expect.objectContaining({ name, addon })
        );
      }
    }
  });

  it("are described by files a build can read without the app", () => {
    const seen = new Set<string>();
    const outside: string[] = [];
    const follow = (file: string) => {
      if (seen.has(file)) {
        return;
      }
      seen.add(file);
      const source = readFileSync(file, "utf8");
      for (const [, isType, from] of source.matchAll(
        /^(?:import|export)\s+(type\s)?[^;]*?from\s+"([^"]+)"/gms
      )) {
        if (isType) {
          continue;
        }
        if (from.startsWith(".")) {
          follow(resolve(dirname(file), `${from}.ts`));
        } else if (from !== "zod") {
          outside.push(`${file}: ${from}`);
        }
      }
    };
    follow(resolve(__dirname, "addon-api.ts"));
    expect(outside).toEqual([]);
    expect(seen.size).toBeGreaterThan(5);
  });

  it("name their addon while it is off", async () => {
    await expect(
      carma.call("floodSimulation.set", { enabled: true })
    ).rejects.toMatchObject({
      code: "unavailable",
      message: expect.stringContaining('the addon "floodSimulation"'),
    });
  });
});

describe("addons.set", () => {
  it("answers once the addon's functions can be called", async () => {
    const { control, calls } = fakeAddons(row({}), () => {
      setTimeout(mountFlood, 150);
    });
    register(control);
    await expect(
      carma.call("addons.set", {
        kind: "floodSimulation",
        enabled: true,
        config: {},
      })
    ).resolves.toMatchObject({
      row: { kind: "floodSimulation", mounted: true },
      functions: ["floodSimulation.getState", "floodSimulation.set"],
    });
    expect(calls).toEqual([["floodSimulation", true, {}]]);
  });

  it("takes {} for an addon the route brings with settings of its own", async () => {
    const { control, calls } = fakeAddons(row({ declared: true }), mountFlood);
    register(control);
    await carma.call("addons.set", {
      kind: "floodSimulation",
      enabled: true,
      config: {},
    });
    expect(calls).toEqual([["floodSimulation", true, undefined]]);
  });

  it("passes on why a switch is refused", async () => {
    register({
      rows: () => [row({})],
      set: () => ({ ok: false, reason: "gesperrt" }),
    });
    await expect(
      carma.call("addons.set", { kind: "floodSimulation", enabled: true })
    ).rejects.toThrow("gesperrt");
  });
});

describe("saved workflows", () => {
  it("run their addon with the saved settings", async () => {
    const { control, calls } = fakeAddons(row({ kind: "compareSwipe" }));
    register(control);
    const workflow = {
      name: "Wischen",
      kind: "compareSwipe",
      config: { appMapSync: "live" },
    };
    await expect(carma.call("workflows.save", workflow)).resolves.toEqual({
      replaced: false,
    });
    await expect(carma.call("workflows.save", workflow)).resolves.toEqual({
      replaced: true,
    });
    await expect(carma.call("workflows.list")).resolves.toEqual([workflow]);
    await carma.call("workflows.run", { name: "Wischen", enabled: true });
    await carma.call("workflows.run", { name: "Wischen", enabled: false });
    expect(calls).toEqual([
      ["compareSwipe", true, workflow.config],
      ["compareSwipe", false, undefined],
    ]);
    await carma.call("workflows.delete", { name: "Wischen" });
    await expect(
      carma.call("workflows.run", { name: "Wischen", enabled: true })
    ).rejects.toThrow('no saved workflow "Wischen"; this page has none');
  });
});
