import {
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  dragRect,
  isFullRect,
  RESIZE_HANDLES,
  type CropRect,
  type DragMode,
  type Point,
  type ResizeHandle,
} from "./crop-rect";
import type { PlanImage } from "./load-plan-image";

const HANDLE_LABELS: Record<ResizeHandle, string> = {
  nw: "Ecke oben links",
  n: "Obere Kante",
  ne: "Ecke oben rechts",
  e: "Rechte Kante",
  se: "Ecke unten rechts",
  s: "Untere Kante",
  sw: "Ecke unten links",
  w: "Linke Kante",
};

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** an arrow key moves by this share of the image's longer side */
const KEY_STEP = 0.01;

const handlePosition = (handle: ResizeHandle): CSSProperties => ({
  left: handle.includes("w") ? "0%" : handle.includes("e") ? "100%" : "50%",
  top: handle.includes("n") ? "0%" : handle.includes("s") ? "100%" : "50%",
  cursor: `${handle}-resize`,
});

const modeOf = (target: EventTarget): DragMode =>
  ((target as HTMLElement).dataset.mode as DragMode | undefined) ?? "draw";

type AreaSelectorProps = {
  image: PlanImage;
  rect: CropRect;
  onChange: (rect: CropRect) => void;
};

/** the whole scan with a rectangle on it to drag, resize or draw anew */
export const AreaSelector = ({ image, rect, onChange }: AreaSelectorProps) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: DragMode;
    from: Point;
    rect: CropRect;
  } | null>(null);

  const toImagePoint = (event: PointerEvent): Point => {
    const box = frameRef.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * image.width,
      y: ((event.clientY - box.top) / box.height) * image.height,
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary) {
      return;
    }
    const mode = modeOf(event.target);
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      // the whole image has nowhere to move to and no outside to draw in
      mode: mode === "move" && isFullRect(rect, image) ? "draw" : mode,
      from: toImagePoint(event),
      rect,
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (drag && event.isPrimary) {
      onChange(
        dragRect(drag.rect, drag.mode, drag.from, toImagePoint(event), image)
      );
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (!arrow) {
      return;
    }
    event.preventDefault();
    const step = Math.max(image.width, image.height) * KEY_STEP;
    onChange(
      dragRect(
        rect,
        modeOf(event.target),
        { x: 0, y: 0 },
        { x: arrow.x * step, y: arrow.y * step },
        image
      )
    );
  };

  const rectStyle: CSSProperties = {
    left: `${(rect.x / image.width) * 100}%`,
    top: `${(rect.y / image.height) * 100}%`,
    width: `${(rect.width / image.width) * 100}%`,
    height: `${(rect.height / image.height) * 100}%`,
  };

  return (
    <div
      ref={frameRef}
      className="relative inline-block cursor-crosshair touch-none select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onLostPointerCapture={() => {
        dragRef.current = null;
      }}
      onKeyDown={onKeyDown}
    >
      <img
        src={image.src}
        alt="Gescannter Lageplan"
        draggable={false}
        className="block max-h-[70vh] max-w-full"
      />
      {/* the dimming is one huge shadow, clipped here so the handles are not */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute"
          style={{ ...rectStyle, boxShadow: "0 0 0 9999px rgba(0,0,0,0.5)" }}
        />
      </div>
      <div className="absolute" style={rectStyle}>
        <button
          type="button"
          data-mode="move"
          aria-label="Ausschnitt verschieben"
          className="absolute inset-0 border-2 border-solid border-[#1677ff] bg-transparent p-0"
          style={{ cursor: isFullRect(rect, image) ? "crosshair" : "move" }}
        />
        {RESIZE_HANDLES.map((handle) => (
          <button
            key={handle}
            type="button"
            data-mode={handle}
            aria-label={HANDLE_LABELS[handle]}
            className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-solid border-white bg-[#1677ff] p-0 shadow"
            style={handlePosition(handle)}
          />
        ))}
      </div>
    </div>
  );
};
