import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCameraRetro } from "@fortawesome/free-solid-svg-icons";
import { Tooltip } from "antd";

import {
  Control,
  ControlButtonStyler,
  type Positions,
} from "@carma-mapping/map-controls-layout";

import { useCameraRestriction } from "@carma-mapping/engines/maplibre";

import type { AddonComponentProps } from "../../lib/registry";
import { useTiltShiftSwitch } from "./tilt-shift-actions";

/** geoportal's topleft column: orbit 85, annotation and manager 90 */
const DEFAULT_CONTROL_POSITION: Positions = "topleft";
const DEFAULT_CONTROL_ORDER = 86;

const ON_COLOR = "#1677ff";

export type TiltShiftControlConfig = {
  /** prefix of the debug look's `localStorage` key, see `TiltShiftConfig` */
  appKey?: string;
  controlPosition?: Positions;
  controlOrder?: number;
};

/**
 * The button that lets the user switch the miniature look: it switches the
 * `tiltShift` addon on and off through the addon overrides, the way the addon
 * manager does, so the route need not declare `tiltShift`. A route declares
 * the button only where the user should decide. The switch outlives a reload
 * where the route declares the addon manager, which stores the overrides; it
 * may do so without its own button (`showControl: false`).
 * 3D view only, like the look: hidden while the camera is restricted.
 */
export const TiltShiftControl = ({
  config,
  libreMap,
}: AddonComponentProps<"tiltShiftControl">) => {
  const {
    controlPosition = DEFAULT_CONTROL_POSITION,
    controlOrder = DEFAULT_CONTROL_ORDER,
  } = config ?? {};

  const { isOn, toggle } = useTiltShiftSwitch();
  const restricted = useCameraRestriction(libreMap)?.restricted ?? true;

  // on the flat map the look draws nothing, so the button would switch
  // nothing visible
  if (restricted) {
    return null;
  }

  return (
    <Control position={controlPosition} order={controlOrder}>
      <Tooltip
        title={
          isOn ? "Miniaturansicht ausschalten" : "Miniaturansicht einschalten"
        }
        placement="right"
      >
        <ControlButtonStyler onClick={toggle} dataTestId="tilt-shift-control">
          <FontAwesomeIcon
            icon={faCameraRetro}
            style={isOn ? { color: ON_COLOR } : undefined}
          />
        </ControlButtonStyler>
      </Tooltip>
    </Control>
  );
};
