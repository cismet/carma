import { StyleProvider } from "@ant-design/cssinjs";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createInitialShadowSimulationState } from "../core/create-shadow-simulation-state";
import { ShadowSimulationSurfaceSettings } from "./ShadowSimulationSurfaceSettings";

afterEach(() => {
  cleanup();
});

describe("shadow surface display settings", () => {
  it("defaults terrain LOD to 2 px and edits it independently of mesh LOD", () => {
    const state = createInitialShadowSimulationState(undefined);
    const setState = vi.fn();
    const { getByRole } = render(
      <StyleProvider mock="server">
        <ShadowSimulationSurfaceSettings state={state} setState={setState} />
      </StyleProvider>
    );
    expect(
      (getByRole("radio", { name: "2 px" }) as HTMLInputElement).checked
    ).toBe(true);
    fireEvent.click(getByRole("radio", { name: "4 px" }));
    expect(setState).toHaveBeenCalledWith({ ...state, terrainErrorTarget: 4 });
  });
  it("keeps terrain colour available without loading the debug view or a mesh", () => {
    const { getByText, queryByText } = render(
      <StyleProvider mock="server">
        <ShadowSimulationSurfaceSettings
          state={createInitialShadowSimulationState(undefined)}
          setState={vi.fn()}
        />
      </StyleProvider>
    );
    expect(getByText("Terrain")).toBeTruthy();
    expect(queryByText("Tileset-LOD")).toBeNull();
    expect(queryByText("Sonnenvektor")).toBeNull();
    expect(queryByText("Tile-Kanten + IDs")).toBeNull();
    expect(queryByText("Qualitätsziel")).toBeNull();
  });

  it("edits the existing mesh state without changing other display options", () => {
    const state = createInitialShadowSimulationState(undefined);
    const setState = vi.fn();
    const { getByRole, getByText } = render(
      <StyleProvider mock="server">
        <ShadowSimulationSurfaceSettings
          state={state}
          setState={setState}
          meshLoaded
          tilesetErrorTarget={6}
        />
      </StyleProvider>
    );
    expect(
      (getByRole("radio", { name: "Auto (6 px)" }) as HTMLInputElement).checked
    ).toBe(true);
    for (const [label, value] of [
      ["0,25 px", 0.25],
      ["0,5 px", 0.5],
      ["1 px", 1],
      ["4 px", 4],
    ] as const) {
      fireEvent.click(getByRole("radio", { name: label }));
      expect(setState).toHaveBeenLastCalledWith({
        ...state,
        meshErrorTarget: value,
      });
    }
    const budget = getByRole("spinbutton", { name: "Mesh-Cache in GiB" });
    expect((budget as HTMLInputElement).value).toBe("");
    expect(budget.getAttribute("placeholder")).toBe("Auto");
    expect(budget.getAttribute("aria-valuemax")).toBe("24");
    fireEvent.change(budget, { target: { value: "8" } });
    expect(setState).toHaveBeenLastCalledWith({
      ...state,
      meshCacheBudgetBytes: 8 * 1024 ** 3,
    });
    fireEvent.click(getByRole("checkbox", { name: "Gebäude volle Deckkraft" }));
    expect(setState).toHaveBeenLastCalledWith({
      ...state,
      buildingsFullOpacity: false,
    });
    expect(
      getByRole("slider", { name: "Mischung aus Meshtextur und Farbe" })
    ).toBeTruthy();
    expect(
      getByRole("slider", { name: "Sättigung der Meshtextur" })
    ).toBeTruthy();
    expect(getByText("0%")).toBeTruthy();
    expect(getByText("100%")).toBeTruthy();
    expect(getByText("250%")).toBeTruthy();
    const brightness = getByRole("slider", {
      name: "Helligkeit der Meshtextur",
    });
    expect(brightness.getAttribute("aria-valuemin")).toBe("0.5");
    expect(brightness.getAttribute("aria-valuemax")).toBe("4");
    const correction = getByRole("checkbox", {
      name: "Farbkorrektur (Mesh 2024)",
    }) as HTMLInputElement;
    expect(correction.checked).toBe(true);
    fireEvent.click(correction);
    expect(setState).toHaveBeenLastCalledWith({
      ...state,
      meshTextureColorCorrection: false,
    });
  });
});
