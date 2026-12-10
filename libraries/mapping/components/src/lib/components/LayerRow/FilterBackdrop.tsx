import type { BgData } from "./useFilterBackground";

const PAD = 0;
const OVERLAP = 12;
const BACKGROUND_COLOR = "rgba(255, 255, 255, 0.8)";
/** the geoportal's `button-shadow`, as one outline around the joined shape */
const SHADOW_FILTER =
  "drop-shadow(0 1px 2px rgba(60, 64, 67, 0.3)) drop-shadow(0 1px 3px rgba(60, 64, 67, 0.15))";

const FilterConnector = ({
  bgData,
  btnBgBottom,
  filterBgTop,
  connectorHeight,
  color,
}: {
  bgData: BgData;
  btnBgBottom: number;
  filterBgTop: number;
  connectorHeight: number;
  color: string;
}) => {
  const btnLeft = bgData.button.x - PAD;
  const btnRight = bgData.button.x + bgData.button.width + PAD;
  const fltLeft = bgData.filter.x - PAD - 2;
  const fltRight = bgData.filter.x + bgData.filter.width + PAD + 2;
  const svgLeft = Math.min(btnLeft, fltLeft);
  const svgRight = Math.max(btnRight, fltRight);
  const svgWidth = svgRight - svgLeft;
  const svgHeight = connectorHeight;
  const gapHeight = filterBgTop - btnBgBottom;

  const r = 12;
  const bl = btnLeft - svgLeft;
  const br = btnRight - svgLeft;
  const fl = fltLeft - svgLeft;
  const fr = fltRight - svgLeft;
  const top = OVERLAP;
  const bot = OVERLAP + gapHeight;
  const clipId = "connector-clip";

  return (
    <svg
      className="absolute pointer-events-none"
      style={{
        zIndex: -1,
        left: svgLeft,
        top: btnBgBottom - OVERLAP,
        width: svgWidth,
        height: svgHeight,
        overflow: "visible",
      }}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={svgWidth} height={bot + 0.5} />
        </clipPath>
      </defs>
      <path
        clipPath={`url(#${clipId})`}
        d={`
          M ${bl},0
          L ${br},0
          L ${br},${top}
          C ${br},${top + gapHeight * 0.7} ${fr - r},${top + gapHeight * 0.5} ${
          fr - r
        },${bot}
          Q ${fr - r},${bot + r} ${fr},${bot + r}
          L ${fr},${svgHeight}
          L ${fl},${svgHeight}
          L ${fl},${bot + r}
          Q ${fl + r},${bot + r} ${fl + r},${bot}
          C ${fl},${top + gapHeight * 0.5} ${bl},${
          top + gapHeight * 0.7
        } ${bl},${top}
          L ${bl},0
          Z
        `}
        fill={color}
      />
    </svg>
  );
};

/**
 * The white backdrop behind a layer row's open panel and the connector that
 * joins it to the row, from the rects `useFilterBackground` measures. Drawn at
 * z-index -1 inside the wrapper, so the row and the panel stay on top.
 */
export const FilterBackdrop = ({
  bgData,
  color = BACKGROUND_COLOR,
  shadow = false,
}: {
  bgData: BgData;
  /** fill of backdrop and connector; a host on a translucent surface needs more than the default */
  color?: string;
  /**
   * Outlines row, connector and panel as one shape. For a light surface
   * (e.g. a white glass pane) on which the white connector alone vanishes.
   * One filter over both parts, so the seam between them casts no shadow.
   */
  shadow?: boolean;
}) => {
  const btnBgBottom = bgData.button.y + bgData.button.height + PAD;
  const filterBgTop = bgData.filter.y - PAD;
  const connectorHeight = filterBgTop - btnBgBottom + OVERLAP * 2;

  const parts = (
    <>
      {connectorHeight > 0 && (
        <FilterConnector
          bgData={bgData}
          btnBgBottom={btnBgBottom}
          filterBgTop={filterBgTop}
          connectorHeight={connectorHeight}
          color={color}
        />
      )}
      <div
        className="absolute pointer-events-none"
        style={{
          zIndex: -1,
          left: bgData.filter.x - PAD,
          top: bgData.filter.y - PAD,
          width: bgData.filter.width + PAD * 2,
          height: bgData.filter.height + PAD * 2,
          backgroundColor: color,
          borderRadius: "12px",
        }}
      />
    </>
  );

  if (!shadow) {
    return parts;
  }
  return (
    <div
      className="absolute inset-0 pointer-events-none"
      style={{ zIndex: -1, filter: SHADOW_FILTER }}
    >
      {parts}
    </div>
  );
};

export default FilterBackdrop;
