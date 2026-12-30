import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faUpDownLeftRight } from "@fortawesome/free-solid-svg-icons";
import {
  ARROWS,
  dragRect,
  fullRect,
  isFullRect,
  RESIZE_HANDLES,
  turnRect,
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

const MARK_COLOR = "#1677ff";

/** an arrow key moves by this share of the image's longer side */
const KEY_STEP = 0.01;

const handlePosition = (handle: ResizeHandle): CSSProperties => ({
  left: handle.includes("w") ? "0%" : handle.includes("e") ? "100%" : "50%",
  top: handle.includes("n") ? "0%" : handle.includes("s") ? "100%" : "50%",
  cursor: `${handle}-resize`,
});

/** a crop mark: an angle at the corners, a bar at the edges */
const markStyle = (handle: ResizeHandle): CSSProperties => {
  if (handle.length === 1) {
    const isFlat = handle === "n" || handle === "s";
    return { inset: isFlat ? "12px 0" : "0 12px", background: MARK_COLOR };
  }
  const side = `4px solid ${MARK_COLOR}`;
  return {
    width: 20,
    height: 20,
    ...(handle.includes("n")
      ? { top: 12, borderTop: side }
      : { bottom: 12, borderBottom: side }),
    ...(handle.includes("w")
      ? { left: 12, borderLeft: side }
      : { right: 12, borderRight: side }),
  };
};

const modeOf = (target: EventTarget): DragMode =>
  ((target as HTMLElement).dataset.mode as DragMode | undefined) ?? "draw";

type AreaSelectorProps = {
  image: PlanImage;
  /** quarter turns clockwise the scan is shown with */
  turns: number;
  /** in pixels of the scan as it is in the file, not as it is turned here */
  rect: CropRect;
  /** ground size of a pixel, when it is known */
  metersPerPixel?: number;
  onChange: (rect: CropRect) => void;
};

/**
 * The whole scan with a rectangle to draw on it, from corner to corner. A drawn one
 * can be resized at its marks and moved by its label; any other drag replaces
 * it. Fills the parent, which has to be a size container.
 */
export const AreaSelector = ({
  image: scan,
  turns,
  rect: scanRect,
  metersPerPixel,
  onChange: onScanRectChange,
}: AreaSelectorProps) => {
  // everything below works on the scan as it is shown
  const image = turnRect(fullRect(scan), scan, turns);
  const rect = turnRect(scanRect, scan, turns);
  const onChange = (next: CropRect) =>
    onScanRectChange(turnRect(next, image, (4 - turns) % 4));

  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: DragMode;
    from: Point;
    rect: CropRect;
  } | null>(null);

  const isFull = isFullRect(rect, image);
  /** where the next rectangle would start, while the mouse is over the scan */
  const [guide, setGuide] = useState<Point | null>(null);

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
    setGuide(null);
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      mode: modeOf(event.target),
      from: toImagePoint(event),
      rect,
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    const drag = dragRef.current;
    if (drag) {
      if (event.isPrimary) {
        onChange(
          dragRect(drag.rect, drag.mode, drag.from, toImagePoint(event), image)
        );
      }
      return;
    }
    setGuide(
      event.pointerType === "mouse" && modeOf(event.target) === "draw"
        ? toImagePoint(event)
        : null
    );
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
      className="relative cursor-crosshair touch-none select-none"
      style={{
        width: `min(100cqw, ${(100 * image.width) / image.height}cqh)`,
        aspectRatio: `${image.width} / ${image.height}`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setGuide(null)}
      onLostPointerCapture={() => {
        dragRef.current = null;
      }}
      onKeyDown={onKeyDown}
    >
      {/* a drag may start beside the scan, to reach its very corner */}
      <div className="absolute -inset-6" />
      <img
        src={scan.src}
        alt="Gescannter Lageplan"
        draggable={false}
        className="absolute left-1/2 top-1/2 max-w-none shadow-2xl"
        style={{
          width: `${(scan.width / image.width) * 100}%`,
          height: `${(scan.height / image.height) * 100}%`,
          transform: `translate(-50%, -50%) rotate(${turns * 90}deg)`,
        }}
      />
      {/* the dimming is one huge shadow, clipped here so the handles are not */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute"
          style={{
            ...rectStyle,
            boxShadow: "0 0 0 9999px rgba(31,39,48,0.65)",
          }}
        />
      </div>
      {guide && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute inset-y-0 w-px bg-[#1677ff]"
            style={{ left: `${(guide.x / image.width) * 100}%` }}
          />
          <div
            className="absolute inset-x-0 h-px bg-[#1677ff]"
            style={{ top: `${(guide.y / image.height) * 100}%` }}
          />
        </div>
      )}
      <div className="pointer-events-none absolute" style={rectStyle}>
        <div className="pointer-events-none absolute inset-0 border border-solid border-[#1677ff]" />
        {RESIZE_HANDLES.map((handle) => (
          <button
            key={handle}
            type="button"
            data-mode={handle}
            aria-label={HANDLE_LABELS[handle]}
            className={`absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 border-0 bg-transparent p-0 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1677ff] ${
              // nothing is marked yet: a drag draws, only the keyboard resizes
              isFull ? "opacity-0" : "pointer-events-auto"
            }`}
            style={handlePosition(handle)}
          >
            <span
              className="pointer-events-none absolute"
              style={markStyle(handle)}
            />
          </button>
        ))}
        {(metersPerPixel || !isFull) && (
          <button
            type="button"
            data-mode="move"
            aria-label="Ausschnitt verschieben"
            disabled={isFull}
            className={`absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded border-0 bg-[#1677ff] px-2 py-1 text-sm tabular-nums text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1677ff] ${
              isFull ? "" : "pointer-events-auto cursor-move"
            }`}
          >
            {!isFull && (
              <FontAwesomeIcon
                icon={faUpDownLeftRight}
                className="pointer-events-none"
              />
            )}
            {metersPerPixel && (
              <span className="pointer-events-none">
                {`${Math.round(rect.width * metersPerPixel)} × ${Math.round(
                  rect.height * metersPerPixel
                )} m`}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
};
