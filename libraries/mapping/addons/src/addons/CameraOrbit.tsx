import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faRotate } from "@fortawesome/free-solid-svg-icons";
import { Tooltip } from "antd";

import {
  Control,
  ControlButtonStyler,
  type Positions,
} from "@carma-mapping/map-controls-layout";

import type { AddonComponentProps } from "../lib/registry";

/** geoportal's topleft column: comparing 75, terrain 80, flood 83, flow 84 */
const DEFAULT_CONTROL_POSITION: Positions = "topleft";
const DEFAULT_CONTROL_ORDER = 85;

/** active-control blue, as used by the other geoportal controls */
const ACTIVE_COLOR = "#1677ff";

const DEFAULT_LABEL = "Um die aktuelle Ansicht kreisen";
const DEFAULT_ACTIVE_LABEL = "Kreisen beenden";

/** the shortcut: this key pressed twice within the window, no modifier held */
const SHORTCUT_KEY = "o";
const SHORTCUT_WINDOW_MS = 400;

/** how often the button reads the map mode and the orbit state */
const STATE_POLL_MS = 250;

export type CameraOrbitConfig = {
  /**
   * Shows an on/off button in the map's button column while the map is in
   * 3D. Default: false. The shortcut (O twice in quick succession) works
   * either way, and so does `carma.mapping3D.toggleOrbit()` for a remote.
   * Touch devices have no keyboard, so a route meant for them needs the button.
   */
  button?: boolean;
  controlPosition?: Positions;
  controlOrder?: number;
  label?: string;
  activeLabel?: string;
};

type CarmaApi = AddonComponentProps<"cameraOrbit">["carma"];

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/**
 * O twice within 400 ms starts or stops the orbit. Ignored while typing in a
 * field and with a modifier held (Shift shows the layer hide buttons). Any key
 * on the map stops a running orbit, so the first O has already stopped it by
 * the time the second arrives: the pair then means "stop", decided by the
 * state at the first press.
 */
const useOrbitShortcut = (api: CarmaApi) => {
  useEffect(() => {
    let firstPress: { time: number; orbiting: boolean } | null = null;
    const onKeyDown = (event: KeyboardEvent) => {
      const isShortcutKey =
        event.key.toLowerCase() === SHORTCUT_KEY &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !event.repeat;
      if (!isShortcutKey || isTypingTarget(event.target)) {
        firstPress = null;
        return;
      }
      if (
        firstPress &&
        event.timeStamp - firstPress.time <= SHORTCUT_WINDOW_MS
      ) {
        if (firstPress.orbiting) {
          api.mapping3D.stopOrbit();
        } else {
          // after this key event has passed the map, whose key listener
          // would stop the orbit again right away
          setTimeout(() => api.mapping3D.startOrbit(), 0);
        }
        firstPress = null;
        return;
      }
      firstPress = {
        time: event.timeStamp,
        orbiting: api.mapping3D.isOrbiting(),
      };
    };
    // capture: the orbit state is read before the map's own key handling
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [api]);
};

/**
 * Map mode and orbit state for the button. The orbit ends on its own (any
 * input on the map, leaving 3D, a remote), so the state is read periodically
 * rather than only after a click.
 */
const useOrbitState = (api: CarmaApi, enabled: boolean) => {
  const [in3d, setIn3d] = useState(false);
  const [orbiting, setOrbiting] = useState(false);

  const read = useCallback(() => {
    setIn3d(api.mapping.getMode() === "3d");
    setOrbiting(api.mapping3D.isOrbiting());
  }, [api]);

  useEffect(() => {
    if (!enabled) return;
    read();
    const timer = setInterval(read, STATE_POLL_MS);
    return () => clearInterval(timer);
  }, [enabled, read]);

  return { in3d, orbiting, read };
};

/**
 * Turns the MapLibre camera around the middle of the current 3D view, keeping
 * pitch and zoom; any input on the map stops it, and so does leaving 3D.
 * Declared on a route, it gives the O O shortcut, and with `button: true` an
 * on/off button that shows only in 3D.
 */
export const CameraOrbit = ({
  config,
  carma: api,
}: AddonComponentProps<"cameraOrbit">) => {
  const {
    button = false,
    controlPosition = DEFAULT_CONTROL_POSITION,
    controlOrder = DEFAULT_CONTROL_ORDER,
    label = DEFAULT_LABEL,
    activeLabel = DEFAULT_ACTIVE_LABEL,
  } = config ?? {};

  useOrbitShortcut(api);
  const { in3d, orbiting, read } = useOrbitState(api, button);

  if (!button || !in3d) {
    return null;
  }

  const toggle = () => {
    api.mapping3D.toggleOrbit();
    read();
  };

  return (
    <Control position={controlPosition} order={controlOrder}>
      <Tooltip title={orbiting ? activeLabel : label} placement="right">
        <ControlButtonStyler onClick={toggle} dataTestId="camera-orbit-control">
          <FontAwesomeIcon
            icon={faRotate}
            style={orbiting ? { color: ACTIVE_COLOR } : undefined}
          />
        </ControlButtonStyler>
      </Tooltip>
    </Control>
  );
};
