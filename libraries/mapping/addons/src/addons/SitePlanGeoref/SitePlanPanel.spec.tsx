import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { AddonProvider } from "@carma-mapping/contexts";

import { useAddonState } from "../../lib/AddonStateContext";
import type { SitePlanSelection } from "./SitePlanGeoref";
import { SitePlanInteractionPanel } from "./SitePlanPanel";

const plan = {
  file: new File([], "plan.jpg"),
  rect: { x: 0, y: 0, width: 400, height: 200 },
  opacity: 0.7,
  dpi: 200,
  placement: { center: [370000, 5676000], metersPerPixel: 0.0635, rotation: 0 },
} as SitePlanSelection;

let state: SitePlanSelection | null | undefined;
let setState: (next: SitePlanSelection | null) => void;

const Probe = () => {
  const [selection, setSelection] = useAddonState("sitePlanGeoref");
  state = selection;
  setState = setSelection;
  return null;
};

const show = (selection: SitePlanSelection) => {
  act(() => setState(selection));
  fireEvent.click(screen.getByLabelText("Maßstab und Drehung zeigen"));
};

beforeEach(() => {
  render(
    <AddonProvider>
      <Probe />
      <SitePlanInteractionPanel />
    </AddonProvider>
  );
});

const scaleInput = () =>
  screen.getByLabelText<HTMLInputElement>("Eigener Maßstab");
const rotationInput = () =>
  screen.getByLabelText<HTMLInputElement>(/^Drehung in Grad/);

it("sets the printed scale around the plan's middle", () => {
  show(plan);
  expect(scaleInput().value).toBe("500");
  fireEvent.click(screen.getByText("1:1000"));
  expect(state?.placement.metersPerPixel).toBeCloseTo(0.127);
  expect(state?.placement.center).toEqual(plan.placement.center);
  fireEvent.change(scaleInput(), { target: { value: "200" } });
  expect(state?.placement.metersPerPixel).toBeCloseTo(0.0254);
});

it("sets the rotation, with a decimal comma", () => {
  show(plan);
  fireEvent.change(rotationInput(), { target: { value: "-12,5" } });
  expect(state?.placement.rotation).toBe(-12.5);
  expect(state?.placement.metersPerPixel).toBe(0.0635);
});

it("does not round a placement that is only looked at", () => {
  const placement = {
    ...plan.placement,
    metersPerPixel: 0.0612345,
    rotation: 3.14159,
  };
  show({ ...plan, placement });
  for (const input of [scaleInput(), rotationInput()]) {
    fireEvent.focus(input);
    fireEvent.blur(input);
  }
  expect(state?.placement).toEqual(placement);
});

it("locks the plan and ends the picking", () => {
  show({ ...plan, isPicking: true });
  expect(scaleInput().disabled).toBe(true);
  fireEvent.click(screen.getByLabelText("Plan fixieren"));
  expect(state).toMatchObject({ isLocked: true, isPicking: false });
  expect(rotationInput().disabled).toBe(true);
  fireEvent.click(screen.getByLabelText("Plan fixieren"));
  expect(state?.isLocked).toBe(false);
  expect(rotationInput().disabled).toBe(false);
});

it("downloads the world file, also of a locked plan", () => {
  const names: string[] = [];
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
  show({ ...plan, isLocked: true });
  fireEvent.click(screen.getByLabelText("Georeferenz herunterladen"));
  click.mockRestore();
  expect(names).toEqual(["plan.jgw"]);
});

it("offers no scale for a scan without a resolution", () => {
  show({ ...plan, dpi: undefined });
  expect(screen.queryByLabelText("Eigener Maßstab")).toBeNull();
  expect(rotationInput().value).toBe("0,00");
});
