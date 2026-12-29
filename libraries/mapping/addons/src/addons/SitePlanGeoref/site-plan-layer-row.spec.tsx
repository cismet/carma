import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";

import { getInteractionButtons, type Layer } from "@carma-mapping/layers";
import { AddonProvider } from "@carma-mapping/contexts";

import { useAddonState } from "../../lib/AddonStateContext";
import type { SitePlanSelection } from "./SitePlanGeoref";
import {
  SITE_PLAN_CONTROL_POINTS_ID,
  SITE_PLAN_LAYER_ID,
  useSitePlanLayerRow,
} from "./site-plan-layer-row";

const plan = { opacity: 0.7 } as SitePlanSelection;

const renderRow = () =>
  renderHook(
    () => {
      const [rows, setRows] = useState<Layer[]>([]);
      const [selection, setSelection] = useAddonState("sitePlanGeoref");
      useSitePlanLayerRow({
        hasRow: rows.length > 0,
        panelOpen: false,
        onAdd: (layer) => setRows((previous) => [...previous, layer]),
        onUpdate: (layer) => setRows([layer]),
        onRemove: () => setRows([]),
      });
      return { rows, setRows, selection, setSelection };
    },
    { wrapper: AddonProvider }
  ).result;

it("shows one row while a plan is on the map", () => {
  const result = renderRow();
  expect(result.current.rows).toEqual([]);
  act(() => result.current.setSelection(plan));
  expect(result.current.rows.map(({ id }) => id)).toEqual([SITE_PLAN_LAYER_ID]);
  act(() => result.current.setSelection(null));
  expect(result.current.rows).toEqual([]);
});

it("adds the row only once the parcel map is in", () => {
  const result = renderRow();
  act(() => result.current.setSelection(plan));
  // the next plan is dropped while the first still has its row
  act(() => result.current.setSelection({ ...plan, isAlkisPending: true }));
  expect(result.current.rows).toEqual([]);
  expect(result.current.selection).not.toBeNull();
  act(() => result.current.setSelection(plan));
  expect(result.current.rows).toHaveLength(1);
  expect(result.current.rows[0].pinned).toBeUndefined();
});

it("switches the picking of control points on and off", () => {
  const result = renderRow();
  const pin = () =>
    getInteractionButtons(result.current.rows[0].interactionButtons).find(
      ({ id }) => id === SITE_PLAN_CONTROL_POINTS_ID
    );
  act(() => result.current.setSelection({ ...plan, isLocked: true }));
  expect(pin()?.switchedOn).toBe(false);
  act(() => pin()?.onClick?.());
  expect(result.current.selection?.isPicking).toBe(true);
  expect(result.current.selection?.isLocked).toBe(false);
  expect(pin()?.switchedOn).toBe(true);
  act(() => pin()?.onClick?.());
  expect(pin()?.switchedOn).toBe(false);
});

it("takes the plan off the map with the row, and shows the next one", () => {
  const result = renderRow();
  act(() => result.current.setSelection(plan));
  act(() => result.current.setRows([]));
  expect(result.current.selection).toBeNull();
  expect(result.current.rows).toEqual([]);
  act(() => result.current.setSelection(plan));
  expect(result.current.rows).toHaveLength(1);
});
