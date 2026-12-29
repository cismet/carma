import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";

import mappingReducer, {
  appendLayer,
  setActiveInteractionButtonID,
  setActiveInteractionLayerID,
} from "../../store/slices/mapping";
import uiReducer from "../../store/slices/ui";
import InteractionView from "./InteractionView";

const SHADOW_TOOLS = "shadow-tools";
const ROW_ID = "__shadow_simulation__";

vi.mock("@carma-mapping/addons", async (importOriginal) => ({
  // the store's app config reads addon entries through the real helpers
  ...(await importOriginal<typeof import("@carma-mapping/addons")>()),
  ADDON_INTERACTION_COMPONENTS: {
    "shadow-tools": () => (
      <div data-testid="sun-panel">
        <button type="button">Zurücksetzen</button>
      </div>
    ),
  },
  TargetAddonHost: () => null,
  resolveActiveTargetAddon: () => null,
}));

vi.mock("./useFilterBackground", () => ({
  useFilterBackground: () => ({
    validBg: null,
    filterRef: { current: null },
    wrapperRef: { current: null },
  }),
}));
vi.mock("./FilterBackdrop", () => ({ default: () => null }));
vi.mock("./LayerFilterControl", () => ({
  default: () => null,
  hasLayerFilterControl: () => false,
}));
vi.mock("./SaveMeasurements", () => ({ default: () => null }));
vi.mock("./SaveMeasurement3dAnnotations", () => ({ default: () => null }));
vi.mock("./MeasurementDrawTools", () => ({ default: () => null }));

const createStoreWithOpenSunPanel = () => {
  const store = configureStore({
    reducer: { mapping: mappingReducer, ui: uiReducer },
  });
  store.dispatch(
    appendLayer({
      id: ROW_ID,
      title: "Schatten",
      type: "object",
      visible: true,
    } as Parameters<typeof appendLayer>[0])
  );
  store.dispatch(setActiveInteractionLayerID(ROW_ID));
  store.dispatch(setActiveInteractionButtonID(SHADOW_TOOLS));
  return store;
};

describe("InteractionView", () => {
  it("closes the sun panel on a press outside it, not inside, on its row or in the info view", () => {
    const store = createStoreWithOpenSunPanel();
    render(
      <Provider store={store}>
        <div id={`layer-${ROW_ID}`}>
          <span>Schatten</span>
          <button
            type="button"
            id={`layerInteractionButton-${ROW_ID}-${SHADOW_TOOLS}`}
          >
            25. Aug. · 15:00
          </button>
        </div>
        <div className="secondary-view">
          <span>Intensität</span>
        </div>
        <div data-testid="map" />
        <InteractionView />
      </Provider>
    );
    const isOpen = () =>
      store.getState().mapping.activeInteractionButtonID === SHADOW_TOOLS;

    expect(screen.getByTestId("sun-panel")).toBeTruthy();

    for (const inside of [
      "Zurücksetzen",
      "25. Aug. · 15:00",
      "Schatten",
      "Intensität",
    ]) {
      act(() => {
        fireEvent.pointerDown(screen.getByText(inside));
      });
      expect(isOpen()).toBe(true);
    }

    act(() => {
      fireEvent.pointerDown(screen.getByTestId("map"));
    });
    expect(isOpen()).toBe(false);
    expect(store.getState().mapping.activeInteractionLayerID).toBeNull();
    expect(screen.queryByTestId("sun-panel")).toBeNull();
  });
});
