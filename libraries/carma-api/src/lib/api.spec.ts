import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { carma, coreApiFunctions, describeApi } from "../index";
import {
  type ApiFunctionDescription,
  CarmaApiError,
  declareApiFunctions,
  defineApiFunction,
  formatApiHelp,
  registerApiFunctions,
} from "./api";
import {
  registerMapLayers,
  registerMapModeController,
  registerMapping,
  type MapAdapter,
} from "./mapping";

const fakeMap = (overrides: Partial<MapAdapter> = {}): MapAdapter => ({
  getMode: () => "2d",
  setMode: () => undefined,
  getPosition2D: () => ({ lat: 51.25, lng: 7.15, zoom: 16 }),
  getCameraPosition3D: () => null,
  ...overrides,
});

const rejection = async (promise: Promise<unknown>): Promise<CarmaApiError> => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CarmaApiError);
    return error as CarmaApiError;
  }
  throw new Error("expected the call to be refused");
};

afterEach(() => {
  registerMapping(null);
  registerMapLayers(null);
  registerMapModeController(null);
});

describe("functions of an addon", () => {
  const raise = {
    name: "lift.raise",
    title: "Raise the lift",
    description: "Raises the lift by some floors.",
    input: z.object({ floors: z.number() }),
    output: z.number(),
    ai: true,
  } as const satisfies ApiFunctionDescription;
  const declaration = { ...raise, addon: "lift" };

  it("are known while the addon is off, and name it", async () => {
    declareApiFunctions([declaration]);
    expect(carma.list().find(({ name }) => name === raise.name)).toMatchObject({
      available: false,
      addon: "lift",
    });
    expect(formatApiHelp("lift.")).toContain("not switched on, addon lift");
    const error = await rejection(carma.call(raise.name, { floors: 1 }));
    expect(error.code).toBe("unavailable");
    expect(error.message).toContain('the addon "lift"');
  });

  it("run while the addon is on, and are listed once", async () => {
    declareApiFunctions([declaration]);
    const remove = registerApiFunctions([
      defineApiFunction({ ...raise, run: ({ floors }) => floors * 2 }),
    ]);
    await expect(carma.call(raise.name, { floors: 2 })).resolves.toBe(4);
    expect(carma.list().filter(({ name }) => name === raise.name)).toEqual([
      expect.objectContaining({ available: true, addon: "lift" }),
    ]);
    remove();
    expect((await rejection(carma.call(raise.name, { floors: 2 }))).code).toBe(
      "unavailable"
    );
  });

  it("say no to an AI before they say what is missing", async () => {
    declareApiFunctions([{ ...declaration, name: "lift.repair", ai: false }]);
    expect(
      (await rejection(carma.call("lift.repair", {}, { caller: "ai" }))).code
    ).toBe("not-for-ai");
  });
});

describe("mapping3D.setEnabled", () => {
  it("is unavailable while nothing on the page switches the view", async () => {
    registerMapping(fakeMap());
    expect(
      (await rejection(carma.call("mapping3D.setEnabled", { enabled: true })))
        .code
    ).toBe("unavailable");
  });

  it("is unavailable on a page without a 3D view", async () => {
    registerMapping(fakeMap());
    registerMapModeController({
      getMode: () => "2d",
      setMode: vi.fn(),
      isSupported3D: () => false,
    });
    expect(
      (await rejection(carma.call("mapping3D.setEnabled", { enabled: true })))
        .code
    ).toBe("unavailable");
  });

  it("answers once the view has arrived, with its state", async () => {
    let mode: "2d" | "3d" = "2d";
    let arrive: (arrived: boolean) => void = () => undefined;
    registerMapping(fakeMap());
    registerMapModeController({
      getMode: () => mode,
      setMode: (next) => {
        mode = next;
      },
      whenInMode: () =>
        new Promise<boolean>((resolve) => {
          arrive = resolve;
        }),
    });
    const answered = vi.fn();

    const switched = carma
      .call("mapping3D.setEnabled", { enabled: true })
      .then(answered);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(answered).not.toHaveBeenCalled();
    arrive(true);
    await switched;
    expect(answered).toHaveBeenCalledWith({ enabled: true, ready: true });
    await expect(carma.call("mapping3D.isEnabled")).resolves.toBe(true);

    const back = carma.call("mapping3D.setEnabled", { enabled: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    arrive(false);
    await expect(back).resolves.toEqual({ enabled: false, ready: false });
  });
});

describe("carma.call", () => {
  it("runs a core function with its input as an object", async () => {
    const flyTo2D = vi.fn();
    registerMapping(fakeMap({ flyTo2D }));

    await expect(
      carma.call("mapping2D.flyTo", { lat: 51.25, lng: 7.15, zoom: 18 })
    ).resolves.toBeNull();
    expect(flyTo2D).toHaveBeenCalledWith(51.25, 7.15, 18);
  });

  it("answers a flight when the map has arrived", async () => {
    let arrive: () => void = () => undefined;
    const whenStill2D = () =>
      new Promise<void>((resolve) => {
        arrive = resolve;
      });
    registerMapping(
      fakeMap({ flyTo2D: vi.fn(), fitBounds2D: () => true, whenStill2D })
    );
    const answered = vi.fn();

    const flight = carma
      .call("mapping2D.flyTo", { lat: 51.25, lng: 7.15 })
      .then(answered);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(answered).not.toHaveBeenCalled();
    arrive();
    await flight;
    expect(answered).toHaveBeenCalledWith(null);

    const fit = carma.call("mapping2D.fitBounds", {
      minLng: 7.1,
      minLat: 51.2,
      maxLng: 7.2,
      maxLat: 51.3,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    arrive();
    await expect(fit).resolves.toBe(true);
  });

  it("returns what the function returns", async () => {
    registerMapping(fakeMap());
    registerMapLayers({ getLayerIDs: () => ["a", "b"] });

    await expect(carma.call("mapping2D.getLayerIDs")).resolves.toEqual([
      "a",
      "b",
    ]);
  });

  it("answers false when the layer to hide is not on the map", async () => {
    const setLayerVisibility = vi.fn(() => true);
    registerMapping(fakeMap());
    registerMapLayers({ hasLayer: (id) => id === "a", setLayerVisibility });

    await expect(
      carma.call("mapping2D.setLayerVisibility", {
        layerId: "b",
        visible: false,
      })
    ).resolves.toBe(false);
    expect(setLayerVisibility).not.toHaveBeenCalled();
    await expect(
      carma.call("mapping2D.setLayerVisibility", {
        layerId: "a",
        visible: false,
      })
    ).resolves.toBe(true);
    expect(setLayerVisibility).toHaveBeenCalledWith("a", false);
  });

  it("says which layer functions the app does not have", async () => {
    registerMapping(fakeMap());
    registerMapLayers({ getLayerIDs: () => ["a"] });

    const available = (name: string) =>
      carma.list().find((fn) => fn.name === name)?.available;
    expect(available("mapping2D.getLayerIDs")).toBe(true);
    expect(available("mapping2D.addLayer")).toBe(false);
    const error = await rejection(
      carma.call("mapping2D.setBackgroundLayer", { id: "lbk" })
    );
    expect(error.code).toBe("unavailable");
  });

  it("has no layer functions without a map", () => {
    registerMapLayers({ getLayerIDs: () => ["a"] });

    expect(
      carma.list().find((fn) => fn.name === "mapping2D.getLayerIDs")?.available
    ).toBe(false);
  });

  it("refuses an unknown name", async () => {
    const error = await rejection(carma.call("mapping2D.nope"));
    expect(error.code).toBe("unknown");
  });

  it("refuses input that does not fit, naming the field", async () => {
    registerMapping(fakeMap());

    const error = await rejection(
      carma.call("mapping2D.flyTo", { lat: "north", lng: 7.15 })
    );
    expect(error.code).toBe("invalid-input");
    expect(error.message).toContain("lat");
  });

  it("refuses a function that cannot run on the page", async () => {
    const error = await rejection(carma.call("mapping2D.getPosition"));
    expect(error.code).toBe("unavailable");
    expect(error.message).toContain("not switched on here");
  });

  it("refuses an AI caller for functions not marked for the AI", async () => {
    const run = vi.fn(() => null);
    const remove = registerApiFunctions([
      defineApiFunction({
        name: "test.internal",
        title: "Internal",
        description: "Only for tests and the console.",
        input: z.object({}),
        output: z.null(),
        run,
      }),
    ]);
    try {
      const error = await rejection(
        carma.call("test.internal", {}, { caller: "ai" })
      );
      expect(error.code).toBe("not-for-ai");
      expect(run).not.toHaveBeenCalled();
      await expect(carma.call("test.internal")).resolves.toBeNull();
    } finally {
      remove();
    }
  });
});

describe("a result that does not fit the description", () => {
  const wrong = defineApiFunction({
    name: "test.wrong",
    title: "Wrong",
    description: "Promises a number and returns a text.",
    input: z.object({}),
    output: z.number(),
    ai: true,
    run: () => "seven" as unknown as number,
  });

  it("is an error for an AI", async () => {
    const remove = registerApiFunctions([wrong]);
    try {
      const error = await rejection(
        carma.call("test.wrong", {}, { caller: "ai" })
      );
      expect(error.code).toBe("invalid-output");
    } finally {
      remove();
    }
  });

  it("is a warning for everybody else", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const remove = registerApiFunctions([wrong]);
    try {
      await expect(carma.call("test.wrong")).resolves.toBe("seven");
      expect(warn).toHaveBeenCalledOnce();
    } finally {
      remove();
      warn.mockRestore();
    }
  });
});

describe("registerApiFunctions", () => {
  it("adds functions until the remover runs", async () => {
    const remove = registerApiFunctions([
      defineApiFunction({
        name: "test.echo",
        title: "Echo",
        description: "Returns its input.",
        input: z.object({ text: z.string() }),
        output: z.object({ text: z.string() }),
        ai: true,
        run: (input) => input,
      }),
    ]);
    await expect(carma.call("test.echo", { text: "x" })).resolves.toEqual({
      text: "x",
    });
    remove();
    expect((await rejection(carma.call("test.echo", { text: "x" }))).code).toBe(
      "unknown"
    );
  });
});

describe("carma.list and api.json", () => {
  it("lists the 15 core functions, all open to the AI", () => {
    const names = coreApiFunctions.map((definition) => definition.name);
    expect(names).toHaveLength(15);
    expect(new Set(names).size).toBe(15);
    expect(coreApiFunctions.every((definition) => definition.ai)).toBe(true);
  });

  it("describes input as JSON Schema with required fields", () => {
    const flyTo = carma.list().find((info) => info.name === "mapping2D.flyTo");
    expect(flyTo).toMatchObject({
      ai: true,
      readOnly: false,
      available: false,
      input: {
        type: "object",
        required: ["lat", "lng"],
        properties: { zoom: { type: "number" } },
      },
    });
  });

  it("marks availability from the registered map", () => {
    registerMapping(fakeMap());
    const position = carma
      .list()
      .find((info) => info.name === "mapping2D.getPosition");
    expect(position?.available).toBe(true);
  });

  it("writes every core function into a JSON document", () => {
    const document = describeApi(coreApiFunctions);
    const roundTrip = JSON.parse(JSON.stringify(document)) as typeof document;
    expect(roundTrip.version).toBe(1);
    expect(roundTrip.functions.map((info) => info.name)).toEqual(
      [...coreApiFunctions.map((definition) => definition.name)].sort((a, b) =>
        a.localeCompare(b)
      )
    );
    for (const info of roundTrip.functions) {
      expect(info.description.length).toBeGreaterThan(0);
      expect(info.input["type"]).toBe("object");
    }
  });

  it("prints one entry per matching function", () => {
    const text = formatApiHelp("background");
    expect(text).toContain(
      'carma.call("mapping2D.setBackgroundLayer", { id })'
    );
    expect(text).toContain('carma.call("mapping2D.getBackgroundLayers")');
    expect(text).not.toContain("flyTo");
  });
});
