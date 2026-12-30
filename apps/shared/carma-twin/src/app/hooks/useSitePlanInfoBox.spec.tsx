import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";

import { useAddonState, type SitePlanSelection } from "@carma-mapping/addons";
import { AddonProvider } from "@carma-mapping/contexts";

import featuresReducer, { setSelectedFeature } from "../store/slices/features";
import { SITE_PLAN_FEATURE_ID, useSitePlanInfoBox } from "./useSitePlanInfoBox";

const plan = {
  file: new File([], "owner.jpg"),
  rect: { x: 0, y: 0, width: 400, height: 200 },
  opacity: 0.7,
  placement: { center: [370000, 5676000], metersPerPixel: 0.06, rotation: 0 },
  isSelected: true,
} as SitePlanSelection;

const setup = () => {
  const store = configureStore({ reducer: { features: featuresReducer } });
  const { result } = renderHook(
    () => {
      useSitePlanInfoBox();
      const [state, setState] = useAddonState("sitePlanGeoref");
      return { state, setState };
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
          <AddonProvider>{children}</AddonProvider>
        </Provider>
      ),
    }
  );
  const shown = () => store.getState().features.selectedFeature;
  return { store, result, shown };
};

it("shows the selected plan, without its file name in the store", () => {
  const { result, shown } = setup();
  act(() => result.current.setState(plan));
  expect(shown()?.id).toBe(SITE_PLAN_FEATURE_ID);
  expect(JSON.stringify(shown())).not.toContain("owner");
  expect(result.current.state?.isSelected).toBe(true);
});

it("deselects the plan when the box moves on, and shows it again", () => {
  const { store, result, shown } = setup();
  act(() => result.current.setState(plan));
  const parcel = { id: "parcel", properties: { title: "Flurstück" } };
  act(() => {
    store.dispatch(setSelectedFeature(parcel));
  });
  expect(result.current.state?.isSelected).toBe(false);
  expect(shown()?.id).toBe("parcel");
  act(() => result.current.setState(plan));
  expect(shown()?.id).toBe(SITE_PLAN_FEATURE_ID);
});

it("closes the box when the plan leaves the map", () => {
  const { result, shown } = setup();
  act(() => result.current.setState(plan));
  act(() => result.current.setState(null));
  expect(shown()).toBeNull();
});
