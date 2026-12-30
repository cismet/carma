import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { AreaSelector } from "./AreaSelector";
import { fullRect, type CropRect } from "./crop-rect";
import type { PlanImage } from "./load-plan-image";

const image = { src: "", width: 1000, height: 600 } as PlanImage;
let rect: CropRect;

const Host = () => {
  const [current, setCurrent] = useState(fullRect(image));
  rect = current;
  return (
    <AreaSelector
      image={image}
      turns={0}
      rect={current}
      onChange={setCurrent}
    />
  );
};

const drag = (target: Element, from: number[], to: number[]) => {
  const fire = (type: string, [clientX, clientY]: number[]) => {
    const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
    Object.assign(event, { isPrimary: true, pointerId: 1 });
    fireEvent(target, event);
  };
  fire("pointerdown", from);
  fire("pointermove", to);
  fire("lostpointercapture", to);
};

beforeEach(() => {
  HTMLElement.prototype.setPointerCapture = vi.fn();
  // one screen pixel is one pixel of the scan
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 1000, 600)
  );
  render(<Host />);
});

it("draws a rectangle with one drag, and a new one from inside it", () => {
  const scan = screen.getByAltText("Gescannter Lageplan");
  drag(scan, [100, 100], [500, 400]);
  expect(rect).toEqual({ x: 100, y: 100, width: 400, height: 300 });
  drag(scan, [200, 200], [300, 300]);
  expect(rect).toEqual({ x: 200, y: 200, width: 100, height: 100 });
});

it("moves the drawn rectangle by its label and resizes it at a mark", () => {
  drag(screen.getByAltText("Gescannter Lageplan"), [100, 100], [500, 400]);
  drag(screen.getByLabelText("Ausschnitt verschieben"), [300, 390], [310, 370]);
  expect(rect).toEqual({ x: 110, y: 80, width: 400, height: 300 });
  drag(screen.getByLabelText("Rechte Kante"), [510, 200], [600, 200]);
  expect(rect).toEqual({ x: 110, y: 80, width: 490, height: 300 });
});
