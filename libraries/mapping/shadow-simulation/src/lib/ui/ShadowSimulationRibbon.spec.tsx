import { StyleProvider } from "@ant-design/cssinjs";
import {
  cleanup,
  fireEvent,
  render as renderComponent,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createInitialShadowDateState,
  createInitialShadowSimulationState,
} from "../core/create-shadow-simulation-state";
import { DEFAULT_SHADOW_SIMULATION_LOCATION } from "../core/solar-position";
import { ShadowSimulationRibbon } from "./ShadowSimulationRibbon";

vi.mock("../runtime/hooks/use-map-center-solar-location", () => ({
  useMapCenterSolarLocation: () => DEFAULT_SHADOW_SIMULATION_LOCATION,
}));
afterEach(cleanup);

// jsdom's selector engine cannot parse AntD's nested :has/:not stylesheet rules.
const render = (ui: ReactNode) =>
  renderComponent(ui, {
    wrapper: ({ children }) => (
      <StyleProvider mock="server">{children}</StyleProvider>
    ),
  });

const renderRibbon = () =>
  render(
    <ShadowSimulationRibbon
      libreMap={null}
      location={DEFAULT_SHADOW_SIMULATION_LOCATION}
      state={createInitialShadowSimulationState(undefined)}
      setState={vi.fn()}
      dateState={createInitialShadowDateState(
        undefined,
        DEFAULT_SHADOW_SIMULATION_LOCATION
      )}
      setDateState={vi.fn()}
    />
  );

describe("shadow ribbon", () => {
  it("shows date and time collapsed and adds the sun's position, the reset and the presets on the chevron", () => {
    const view = renderRibbon();
    expect(view.getByRole("button", { name: "Datum auswählen" })).toBeTruthy();
    expect(view.getByRole("slider", { name: "Uhrzeit" })).toBeTruthy();
    expect(view.queryByText(/Azimut/)).toBeNull();
    expect(view.queryByRole("button", { name: /Zurücksetzen/ })).toBeNull();

    const toggle = view.getByRole("button", { name: "Einstellungen anzeigen" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-label")).toBe("Einstellungen ausblenden");
    expect(view.getByText(/Höhe .*° · Azimut .*°/)).toBeTruthy();
    expect(view.getByRole("button", { name: /Zurücksetzen/ })).toBeTruthy();
    expect(view.getByRole("button", { name: "Heute" })).toBeTruthy();

    fireEvent.click(toggle);
    expect(view.queryByText(/Azimut/)).toBeNull();
  });

  it("leaves the intensity to the layer info view", () => {
    const view = renderRibbon();
    fireEvent.click(
      view.getByRole("button", { name: "Einstellungen anzeigen" })
    );
    expect(view.queryByLabelText("Schattenintensität")).toBeNull();
    expect(
      view.queryByRole("button", { name: "Darstellungseinstellungen" })
    ).toBeNull();
  });
});
