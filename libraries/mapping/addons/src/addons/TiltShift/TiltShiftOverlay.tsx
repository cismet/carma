import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { Map as MaplibreMap } from "maplibre-gl";

import { tiltShiftStrips, type TiltShiftStrip } from "./tilt-shift-bands";
import type { TiltShiftLook } from "./tilt-shift-look";

const OVERLAY_STYLE: CSSProperties = {
  position: "absolute",
  inset: 0,
  pointerEvents: "none",
  overflow: "hidden",
};

const percent = (share: number) => `${share * 100}%`;

const stripStyle = (strip: TiltShiftStrip): CSSProperties => {
  // the strip fades in from its edge facing the sharp band
  const direction = strip.side === "top" ? "to top" : "to bottom";
  const mask = `linear-gradient(${direction}, transparent 0%, black ${percent(
    strip.fadeShare
  )})`;
  const filter = `blur(${strip.blurPx.toFixed(2)}px)`;
  return {
    position: "absolute",
    left: 0,
    right: 0,
    top: percent(strip.top),
    height: percent(strip.height),
    pointerEvents: "none",
    backdropFilter: filter,
    WebkitBackdropFilter: filter,
    maskImage: mask,
    WebkitMaskImage: mask,
  };
};

/**
 * The blurred bands over the map: a pointer-transparent layer inside the map
 * container, on top of the canvas and the markers, below MapLibre's own
 * controls. The browser's compositor does the blur, so the map's rendering is
 * not touched; unmounting removes the node and the cost with it.
 */
export const TiltShiftOverlay = ({
  map,
  look,
}: {
  map: MaplibreMap;
  look: TiltShiftLook;
}) => {
  const [host, setHost] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = map.getContainer();
    const element = document.createElement("div");
    element.className = "carma-tilt-shift";
    element.setAttribute("aria-hidden", "true");
    Object.assign(element.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
    });
    const controls = container.querySelector(
      ":scope > .maplibregl-control-container"
    );
    container.insertBefore(element, controls);
    setHost(element);
    return () => {
      element.remove();
      setHost(null);
    };
  }, [map]);

  const strips = useMemo(() => tiltShiftStrips(look), [look]);

  if (!host || strips.length === 0) {
    return null;
  }

  return createPortal(
    <div style={OVERLAY_STYLE} data-test-id="tilt-shift-overlay">
      {strips.map((strip, index) => (
        <div key={`${strip.side}-${index}`} style={stripStyle(strip)} />
      ))}
    </div>,
    host
  );
};
