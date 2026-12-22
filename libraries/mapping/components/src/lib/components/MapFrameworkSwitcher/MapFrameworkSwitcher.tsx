import {
  type CSSProperties,
  type MouseEvent,
  useState,
  forwardRef,
} from "react";
import { Tooltip } from "antd";
import UAParser from "ua-parser-js";
import { ControlButtonStyler } from "@carma-mapping/map-controls-layout";

type MapFrameworkSwitcherProps = {
  disabled?: boolean;
  useDisabledStyle?: boolean;
  className?: string;
  nativeTooltip?: boolean;
  enableMobileWarning?: boolean;
  switchTo3DText?: string;
  switchTo2DText?: string;
  style?: CSSProperties;
  /** whether the map shows its 3D view */
  is3d: boolean;
  onToggle?: () => void | Promise<void>;
};

export type { MapFrameworkSwitcherProps };

const parser = new UAParser();
const isMobileUA = parser.getDevice().type === "mobile";
const isTabletUA = parser.getDevice().type === "tablet";
const isMobileOrTablet = isMobileUA || isTabletUA;

const LOCALE_DE_WARNING_ENABLE_3D_MODE = `Achtung ⚠️\n\nDie 3D-Darstellung stellt hohe Anforderungen an die Speicherausstattung Ihres Endgerätes. Bei leistungsschwächeren Geräten funktioniert der 3D-Modus eventuell nicht stabil.`;

const LOCALE_DE_SWITCH_TO_3D_MODE = `Zur 3D-Ansicht wechseln`;
const LOCALE_DE_SWITCH_TO_2D_MODE = `Zur 2D-Ansicht wechseln`;

export const MapFrameworkSwitcher = forwardRef<
  HTMLButtonElement,
  MapFrameworkSwitcherProps
>(
  (
    {
      disabled,
      useDisabledStyle,
      className,
      nativeTooltip = false,
      enableMobileWarning = false,
      switchTo3DText = LOCALE_DE_SWITCH_TO_3D_MODE,
      switchTo2DText = LOCALE_DE_SWITCH_TO_2D_MODE,
      style,
      is3d,
      onToggle,
    },
    ref
  ) => {
    const [hasConfirmed, setHasConfirmed] = useState(false);
    const is2d = !is3d;

    const handleSwitchMapMode = async (e: MouseEvent) => {
      e.preventDefault();

      if (is2d && !hasConfirmed && enableMobileWarning && isMobileOrTablet) {
        const confirmed = window.confirm(LOCALE_DE_WARNING_ENABLE_3D_MODE);
        if (confirmed) setHasConfirmed(true);
        else return;
      }

      await onToggle?.();
    };

    const switchInfoText = is2d ? switchTo3DText : switchTo2DText;

    const button = (
      <ControlButtonStyler
        className={("font-semibold " + (className || "")).trim()}
        onClick={handleSwitchMapMode}
        disabled={disabled === true || !onToggle}
        useDisabledStyle={useDisabledStyle}
        title={nativeTooltip ? switchInfoText : undefined}
        dataTestId={is2d ? "3d-control" : "2d-control"}
        ref={ref}
      >
        {is2d ? "3D" : "2D"}
      </ControlButtonStyler>
    );

    const content = nativeTooltip ? (
      button
    ) : (
      <Tooltip title={switchInfoText} placement="right">
        <span className="inline-block">{button}</span>
      </Tooltip>
    );

    return style ? <div style={style}>{content}</div> : content;
  }
);
