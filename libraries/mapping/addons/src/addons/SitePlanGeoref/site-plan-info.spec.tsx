import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { AddonProvider } from "@carma-mapping/contexts";

import { useAddonState } from "../../lib/AddonStateContext";
import * as jpegGeoref from "./jpeg-georef";
import { recenterPlan } from "./placement";
import type { SitePlanSelection } from "./SitePlanGeoref";
import { sitePlanInfoOf, useSitePlanActions } from "./site-plan-info";

const plan = {
  file: new File([], "plan.jpg"),
  rect: { x: 0, y: 0, width: 400, height: 200 },
  opacity: 0.7,
  dpi: 200,
  placement: {
    center: [370000, 5676000],
    metersPerPixel: 0.0635,
    rotation: 2.44,
  },
} as SitePlanSelection;

it("tells how the plan lies", () => {
  expect(sitePlanInfoOf(plan)).toMatchObject({
    title: "plan.jpg",
    additionalInfo: "Maßstab 1:500 · Drehung 2,4°",
  });
  expect(sitePlanInfoOf({ ...plan, dpi: undefined }).additionalInfo).toBe(
    "Drehung 2,4°"
  );
});

it("tells how well the control points fit", () => {
  const lineOf = (count: number, worstError: number) =>
    sitePlanInfoOf({
      ...plan,
      fit: { count, worstError },
    }).additionalInfo.split("\n")[1];
  expect(lineOf(0, 0)).toBeUndefined();
  expect(lineOf(1, 0)).toBe("1 Passpunkt");
  expect(lineOf(2, 0.001)).toBe("2 Passpunkte");
  expect(lineOf(3, 0.084)).toBe("3 Passpunkte, größte Abweichung 0,08 m");
});

it("says what to do next, after what went wrong", () => {
  const linesOf = (change: Partial<SitePlanSelection>) =>
    sitePlanInfoOf({ ...plan, ...change }).subtitle.split("\n");
  expect(linesOf({})).toEqual([expect.stringMatching(/^Am Plan ziehen/)]);
  expect(linesOf({})[0]).not.toContain("Taste G");
  expect(linesOf({ markedRect: plan.rect })[0]).toContain("Taste G");
  expect(linesOf({ isLocked: true })[0]).toContain("fixiert");
  const picking = { isPicking: true, isPointRejected: true } as const;
  expect(
    linesOf({ ...picking, pickStep: "plan", isAlkisMissing: true })
  ).toEqual([
    expect.stringContaining("ALKIS"),
    expect.stringContaining("zu nah"),
    expect.stringMatching(/^Passpunkt auf dem Plan/),
  ]);
  // left over from picking that has ended
  expect(linesOf({ pickStep: "ground", isPointRejected: true })).toEqual(
    linesOf({})
  );
});

it("downloads the world file, also of a locked plan", () => {
  const names: string[] = [];
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
  URL.createObjectURL ??= () => "blob:";
  URL.revokeObjectURL ??= () => undefined;
  const { result } = renderHook(
    () => ({
      actions: useSitePlanActions(),
      setPlan: useAddonState("sitePlanGeoref")[1],
    }),
    { wrapper: AddonProvider }
  );
  act(() => result.current.setPlan({ ...plan, isLocked: true }));
  result.current.actions.download();
  click.mockRestore();
  expect(names).toEqual(["plan.jgw"]);
});

it("saves the marked part while the whole scan is shown, and says when it fails", async () => {
  const write = vi
    .spyOn(jpegGeoref, "downloadWithGeoref")
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("gone"));
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { result } = renderHook(
    () => ({
      actions: useSitePlanActions(),
      setPlan: useAddonState("sitePlanGeoref")[1],
    }),
    { wrapper: AddonProvider }
  );
  act(() => result.current.setPlan(plan));
  // no JPEG
  expect(result.current.actions.canSave).toBe(false);

  const file = new File([], "plan.jpg", { type: "image/jpeg" });
  const imageSize = { width: 400, height: 200 };
  const markedRect = { x: 100, y: 20, width: 120, height: 80 };
  act(() => result.current.setPlan({ ...plan, file, imageSize, markedRect }));
  expect(result.current.actions.canSave).toBe(true);
  await act(() => result.current.actions.save());
  expect(write).toHaveBeenCalledWith(file, {
    placement: recenterPlan(plan.placement, { x: -40, y: -40 }),
    rect: markedRect,
    image: imageSize,
  });
  expect(result.current.actions.info?.subtitle).not.toContain("gespeichert");

  await act(() => result.current.actions.save());
  expect(result.current.actions.info?.subtitle).toContain("nicht gespeichert");
  write.mockRestore();
  log.mockRestore();
});
