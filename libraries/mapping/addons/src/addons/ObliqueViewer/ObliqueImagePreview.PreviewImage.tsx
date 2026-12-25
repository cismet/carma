import type { CSSProperties, FC } from "react";

import {
  PREVIEW_HEIGHT_VAR,
  PREVIEW_PAN_X_VAR,
  PREVIEW_PAN_Y_VAR,
  PREVIEW_WIDTH_VAR,
} from "./hooks/usePreviewSizeSync";

type PreviewImageProps = {
  src: string;
  alt: string;
  /** fade in over 0.8 s rather than appear */
  fadeIn: boolean;
  /** shown at all; false keeps the element but hides it at once */
  shown: boolean;
  borderStyle?: string;
  boxShadowStyle?: string;
  /** puts the principal point on the screen centre */
  translate: string;
  /** turns the image about the principal point, degrees */
  rollDeg: number;
  /**
   * The photo's opacity while shown, 0 to 1, for a slider: it follows at
   * once instead of fading
   */
  opacity?: number;
};

/**
 * The image itself, centred on the principal point and sized by the CSS
 * variables the size sync writes. The principal point is the screen centre
 * shifted by the pan; the roll goes on a wrapper turning about it.
 */
export const PreviewImage: FC<PreviewImageProps> = ({
  src,
  alt,
  fadeIn,
  shown,
  borderStyle,
  boxShadowStyle,
  translate,
  rollDeg,
  opacity,
}) => {
  const wrapperStyle: CSSProperties = {
    position: "absolute",
    inset: 0,
    transform: `rotate(${rollDeg}deg)`,
    transformOrigin: `calc(50% + var(${PREVIEW_PAN_X_VAR}, 0px)) calc(50% + var(${PREVIEW_PAN_Y_VAR}, 0px))`,
    pointerEvents: "none",
    zIndex: 2,
  };
  const imageStyle: CSSProperties = {
    position: "absolute",
    left: `calc(50% + var(${PREVIEW_PAN_X_VAR}, 0px))`,
    top: `calc(50% + var(${PREVIEW_PAN_Y_VAR}, 0px))`,
    transform: translate,
    width: `var(${PREVIEW_WIDTH_VAR}, 0px)`,
    height: `var(${PREVIEW_HEIGHT_VAR}, 0px)`,
    minWidth: `var(${PREVIEW_WIDTH_VAR}, 0px)`,
    minHeight: `var(${PREVIEW_HEIGHT_VAR}, 0px)`,
    boxSizing: "content-box",
    pointerEvents: "none",
    opacity: shown ? opacity ?? 1 : 0,
    transition:
      opacity !== undefined
        ? "none"
        : fadeIn
        ? "opacity 0.8s linear"
        : "opacity 0s linear",
    border: borderStyle,
    boxShadow: boxShadowStyle,
  };
  return (
    <div style={wrapperStyle}>
      <img src={src} alt={alt} style={imageStyle} draggable={false} />
    </div>
  );
};
