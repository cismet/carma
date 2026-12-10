import { useCallback, useMemo } from "react";

import { useFeatureFlags } from "@carma-providers/feature-flag";

import {
  applyAddonOverrides,
  toggleAddonOverride,
} from "../../lib/addon-overrides";
import { usePersistedAddonOverrides } from "../../lib/addon-overrides-storage";
import { useAddonState, useRouteAddons } from "../../lib/AddonStateContext";
import {
  normalizeAddonEntries,
  resolveAddonEntries,
  type AddonEntry,
} from "../../lib/registry";
import {
  LOOK_KEYS,
  TILT_SHIFT_LOOK_DEFAULT,
  resolveTiltShiftLook,
  type TiltShiftLook,
} from "./tilt-shift-look";

export {
  TILT_SHIFT_LOOK_BOUNDS,
  TILT_SHIFT_LOOK_DEFAULT,
  resolveTiltShiftLook,
  type TiltShiftLook,
} from "./tilt-shift-look";

/**
 * The miniature look is on while the `tiltShift` addon is mounted; there is no
 * flag of its own. Whoever switches it switches the addon, the way the addon
 * manager does: a route by declaring it, the button (`tiltShiftControl`) and
 * the row's ✕ through the addon overrides, and so does any API that switches
 * addons. The channel below carries only what the row, the ribbon and the
 * overlay share while it runs.
 */

export type TiltShiftState = {
  /**
   * Whether the addon is mounted, which is the look being on in the 3D view.
   * The row exists only then.
   */
  active: boolean;
  /** whether the host shows the ribbon; the row's icon is blue then */
  panelOpen: boolean;
  look: TiltShiftLook;
};

export const TILT_SHIFT_STATE_DEFAULT: TiltShiftState = {
  active: false,
  panelOpen: false,
  look: TILT_SHIFT_LOOK_DEFAULT,
};

const TILT_SHIFT_KIND = "tiltShift";

/** the debug flag that shows the layer-bar row and its sliders */
const DEBUG_FLAG = "isDebugMode";

/**
 * The prefix of the `localStorage` key when no entry names one; the geoportal
 * declares its own (`appKey: "geoportal"`) on the button.
 */
const DEFAULT_APP_KEY = "carma";

/** what the route declares for the look: its key prefix and its own look */
type TiltShiftRouteSetup = {
  storageKey: string;
  /** the route's `look`, or the built-in one; what the reset goes back to */
  look: TiltShiftLook;
};

const readRouteSetup = (
  addons?: readonly AddonEntry[]
): TiltShiftRouteSetup => {
  const entries = normalizeAddonEntries(addons);
  const look = entries.find(({ kind }) => kind === TILT_SHIFT_KIND);
  const control = entries.find(({ kind }) => kind === "tiltShiftControl");
  const lookConfig = look?.kind === "tiltShift" ? look.config : undefined;
  const controlConfig =
    control?.kind === "tiltShiftControl" ? control.config : undefined;
  const appKey = lookConfig?.appKey || controlConfig?.appKey;
  return {
    storageKey: `${appKey || DEFAULT_APP_KEY}::tiltShiftLook`,
    look: resolveTiltShiftLook(lookConfig?.look),
  };
};

export const tiltShiftStorageKey = (addons?: readonly AddonEntry[]): string =>
  readRouteSetup(addons).storageKey;

/**
 * The tuned look outlives a reload only in debug, where the sliders are;
 * everywhere else the route's look stands and one left over from a debug
 * session is ignored.
 */
const loadStoredLook = (
  storageKey: string,
  base: TiltShiftLook
): TiltShiftLook | undefined => {
  try {
    const raw = window.localStorage.getItem(storageKey);
    return raw ? resolveTiltShiftLook(JSON.parse(raw), base) : undefined;
  } catch (error) {
    console.warn("[ADDON STATE] the stored miniature look is unusable", error);
    return undefined;
  }
};

const saveLook = (storageKey: string, look: TiltShiftLook) => {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(look));
  } catch (error) {
    console.warn("[ADDON STATE] the miniature look could not be stored", error);
  }
};

/** whether this session shows the row and its sliders */
export const useTiltShiftDebug = (): boolean =>
  Boolean(useFeatureFlags()[DEBUG_FLAG]);

/**
 * The look as an addon switch: on while the route's addons, with the
 * overrides applied, contain `tiltShift`. Switching writes the overrides, so
 * the host mounts or unmounts it like any switched addon.
 */
export const useTiltShiftSwitch = () => {
  const addons = useRouteAddons();
  const [overrides, updateOverrides] = usePersistedAddonOverrides();
  const isOn = useMemo(
    () =>
      applyAddonOverrides(resolveAddonEntries(addons), overrides).some(
        ({ kind }) => kind === TILT_SHIFT_KIND
      ),
    [addons, overrides]
  );
  const setOn = useCallback(
    (on: boolean) =>
      updateOverrides((previous) =>
        toggleAddonOverride(previous, TILT_SHIFT_KIND, on)
      ),
    [updateOverrides]
  );
  const toggle = useCallback(() => setOn(!isOn), [setOn, isOn]);
  return { isOn, setOn, toggle };
};

/**
 * The channel with the stored look in front of it in debug, read
 * synchronously so the overlay never renders the route's look first.
 */
const useStoredTiltShiftState = () => {
  const [sessionState, setSessionState] = useAddonState("tiltShift");
  const addons = useRouteAddons();
  const keepLook = useTiltShiftDebug();
  const setup = useMemo(() => readRouteSetup(addons), [addons]);
  const initial = useMemo<TiltShiftState>(
    () => ({
      ...TILT_SHIFT_STATE_DEFAULT,
      look:
        (keepLook && loadStoredLook(setup.storageKey, setup.look)) ||
        setup.look,
    }),
    [keepLook, setup]
  );
  const state = sessionState ?? initial;

  const setState = useCallback(
    (updater: (previous: TiltShiftState) => TiltShiftState) =>
      setSessionState((previous) => {
        const base = previous ?? initial;
        const next = updater(base);
        if (keepLook && next.look !== base.look) {
          saveLook(setup.storageKey, next.look);
        }
        return next;
      }),
    [setSessionState, initial, keepLook, setup.storageKey]
  );

  return { state, setState, configuredLook: setup.look };
};

/** one entry point for every writer, so row, ribbon and overlay agree */
export const useTiltShiftActions = () => {
  const { state, setState, configuredLook } = useStoredTiltShiftState();

  const setActive = useCallback(
    (active: boolean) =>
      setState((previous) =>
        previous.active === active ? previous : { ...previous, active }
      ),
    [setState]
  );

  const setPanelOpen = useCallback(
    (panelOpen: boolean) =>
      setState((previous) =>
        previous.panelOpen === panelOpen ? previous : { ...previous, panelOpen }
      ),
    [setState]
  );

  const setLook = useCallback(
    (patch: Partial<TiltShiftLook>) =>
      setState((previous) => {
        const look = resolveTiltShiftLook(
          { ...previous.look, ...patch },
          previous.look
        );
        return LOOK_KEYS.every((key) => look[key] === previous.look[key])
          ? previous
          : { ...previous, look };
      }),
    [setState]
  );

  /** back to the route's configured look, or the built-in one without */
  const resetLook = useCallback(
    () => setLook(configuredLook),
    [setLook, configuredLook]
  );

  return {
    ...state,
    setActive,
    setPanelOpen,
    setLook,
    resetLook,
  };
};
