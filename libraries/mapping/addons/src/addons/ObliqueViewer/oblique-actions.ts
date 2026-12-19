import { useCallback, useMemo } from "react";

import { useAddonState, useRouteAddons } from "../../lib/AddonStateContext";
import { BACKDROP_LOOK_BOUNDS, BACKDROP_LOOK_DEFAULT } from "./config";
import type { PreviewQualityChoice } from "./constants";
import {
  loadObliqueState,
  obliqueStateStorageKey,
  saveObliqueState,
} from "./oblique-storage";
import { strings } from "./strings.de";
import type { CardinalDirection, ObliqueBackdropLook } from "./types";
import { cardinalLetter } from "./utils/orientation";

/**
 * Everything about the oblique viewer, in one channel.
 *
 * The engine (`ObliqueViewer`) holds the map and the image data and writes
 * what it knows: loading, the selected image, the sector the camera looks
 * into, the siblings, whether the preview is up. The layer-bar row and the
 * ribbon sit in the host's tree, read the channel and write the user's
 * choices back: on/off, quality, the backdrop look. What the ribbon cannot
 * do itself, turning the camera or flying to an image, it asks for through
 * `request`, which the engine answers and clears.
 */

/** what the ribbon can ask the engine to do */
export type ObliqueCommand =
  | { type: "rotate"; clockwise: boolean }
  | { type: "rotateTo"; direction: CardinalDirection }
  | { type: "sibling"; direction: CardinalDirection }
  | { type: "flyToImage" }
  | { type: "closePreview" };

/** one flight the year switch offers */
export type ObliqueSeriesOption = {
  id: string;
  /** what the switch shows, e.g. "2026" */
  label: string;
  /** the switch's tooltip */
  title: string;
};

/**
 * The last sequence number handed out. It never goes back: the engine
 * clears a request once taken and skips a number it has handled, so a
 * number counted on from the cleared state (1 again) would be swallowed.
 */
let lastRequestSeq = 0;

/** a command with the sequence number that tells one request from the next */
export type ObliqueRequest = ObliqueCommand & { seq: number };

export type ObliqueViewerState = {
  /** whether the viewer runs; the row exists exactly while it does */
  isOn: boolean;
  title: string;
  /** whether the host shows the ribbon; the row's icon is blue then */
  panelOpen: boolean;
  /**
   * Whether the ribbon was open when the viewer last ran: it opens with the
   * viewer only then. With nothing stored yet (the first start ever) it
   * opens, so a new user sees the tools at once
   */
  ribbonOpen: boolean;
  /** the flight the user chose; null is the first the route offers */
  seriesId: string | null;
  /** the flights to choose from, published by the engine */
  seriesOptions: ObliqueSeriesOption[];
  /**
   * Whether the running flight has the JPEG quality levels: without them
   * there is no "HQ" and nothing to download or open
   */
  jpegPreviews: boolean;
  /** the dataset is being fetched or indexed */
  isLoading: boolean;
  isAllDataReady: boolean;
  error: string | null;
  /** the image nearest the map centre in the current sector, or the one flown to */
  selectedImageId: string | null;
  selectedCameraId: string | null;
  /** the sector the camera looks into, null until the map is tilted */
  activeDirection: CardinalDirection | null;
  /** the neighbours of the selected image, by the direction they lie in */
  siblingIds: Partial<Record<CardinalDirection, string>>;
  /** the image is shown over the map, aligned with the camera */
  previewVisible: boolean;
  /** a flight or a turn is under way; the ribbon holds its buttons meanwhile */
  isBusy: boolean;
  previewQuality: PreviewQualityChoice;
  backdropLook: ObliqueBackdropLook;
  /** the selected image at download quality, for the ribbon's buttons */
  downloadUrl: string | null;
  /**
   * Whether the server has that file: null while asking or not asked,
   * false when it is missing or the server does not answer
   */
  downloadAvailable: boolean | null;
  /** the ribbon's last command for the engine; the engine clears it */
  request: ObliqueRequest | null;
};

export const OBLIQUE_STATE_DEFAULT: ObliqueViewerState = {
  isOn: false,
  title: strings.title,
  panelOpen: false,
  ribbonOpen: true,
  seriesId: null,
  seriesOptions: [],
  jpegPreviews: true,
  isLoading: false,
  isAllDataReady: false,
  error: null,
  selectedImageId: null,
  selectedCameraId: null,
  activeDirection: null,
  siblingIds: {},
  previewVisible: false,
  isBusy: false,
  previewQuality: "standard",
  backdropLook: BACKDROP_LOOK_DEFAULT,
  downloadUrl: null,
  downloadAvailable: null,
  request: null,
};

/** defaults filled in and every knob clamped to its slider's bounds */
export const resolveBackdropLook = (
  look?: Partial<ObliqueBackdropLook>
): ObliqueBackdropLook => {
  const resolved: ObliqueBackdropLook = { ...BACKDROP_LOOK_DEFAULT };
  if (!look) return resolved;
  for (const key of Object.keys(BACKDROP_LOOK_BOUNDS) as (keyof ObliqueBackdropLook)[]) {
    const value = look[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      const [min, max] = BACKDROP_LOOK_BOUNDS[key];
      resolved[key] = Math.min(max, Math.max(min, value));
    }
  }
  return resolved;
};

const sameLook = (a: ObliqueBackdropLook, b: ObliqueBackdropLook): boolean =>
  a.brightness === b.brightness &&
  a.contrast === b.contrast &&
  a.saturation === b.saturation;

/** the flight running: the chosen one, or the first on offer */
export const activeSeriesOption = (
  seriesId: string | null,
  options: readonly ObliqueSeriesOption[]
): ObliqueSeriesOption | undefined =>
  options.find(({ id }) => id === seriesId) ?? options[0];

/**
 * "N", what the row shows: the sector the camera looks into. The image id
 * means nothing to a user there; the year has its own dropdown next to it.
 */
export const formatDirectionLabel = (
  direction: CardinalDirection | null,
  imageId: string | null
): string => (!imageId || direction === null ? "…" : cardinalLetter(direction));

/**
 * "2026 · N · FW_05_7206", what the expanded ribbon calls the selected
 * image, next to the feedback button that mails about it; the year only
 * when there is more than one to choose from
 */
export const formatImageLabel = (
  direction: CardinalDirection | null,
  imageId: string | null,
  seriesLabel?: string
): string => {
  if (!imageId) return "…";
  const year = seriesLabel ? `${seriesLabel} · ` : "";
  const letter = direction === null ? "" : `${cardinalLetter(direction)} · `;
  return `${year}${letter}${imageId}`;
};

/**
 * The channel with its `localStorage` mirror in front of it, the way the
 * flood keeps its state: a viewer the user switched on is on again after a
 * reload, and the row the host restores finds it running.
 */
const useStoredObliqueState = () => {
  const [sessionState, setSessionState] = useAddonState("obliqueViewer");
  const addons = useRouteAddons();
  const storageKey = useMemo(() => obliqueStateStorageKey(addons), [addons]);
  const storedState = useMemo(() => loadObliqueState(storageKey), [storageKey]);
  const state = sessionState ?? storedState ?? OBLIQUE_STATE_DEFAULT;

  const setState = useCallback(
    (updater: (previous: ObliqueViewerState) => ObliqueViewerState) =>
      setSessionState((previous) => {
        const next = updater(
          previous ?? loadObliqueState(storageKey) ?? OBLIQUE_STATE_DEFAULT
        );
        saveObliqueState(storageKey, next);
        return next;
      }),
    [setSessionState, storageKey]
  );

  return { state, setState };
};

type Patch = Partial<Omit<ObliqueViewerState, "request">>;

const samePatch = (state: ObliqueViewerState, patch: Patch): boolean =>
  (Object.keys(patch) as (keyof Patch)[]).every((key) => {
    const next = patch[key];
    const previous = state[key];
    if (key === "backdropLook") {
      return sameLook(previous as ObliqueBackdropLook, next as ObliqueBackdropLook);
    }
    if (key === "seriesOptions") {
      const a = previous as ObliqueSeriesOption[];
      const b = next as ObliqueSeriesOption[];
      return (
        a.length === b.length &&
        a.every(
          (option, i) =>
            option.id === b[i].id &&
            option.label === b[i].label &&
            option.title === b[i].title
        )
      );
    }
    if (key === "siblingIds") {
      const a = previous as ObliqueViewerState["siblingIds"];
      const b = next as ObliqueViewerState["siblingIds"];
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      return [...keys].every(
        (k) => a[k as unknown as CardinalDirection] === b[k as unknown as CardinalDirection]
      );
    }
    return previous === next;
  });

/**
 * One entry point for every writer, so the row, the ribbon and the engine
 * cannot drift.
 */
export const useObliqueViewerActions = () => {
  const { state, setState } = useStoredObliqueState();

  /** several fields at once; a patch that changes nothing is dropped */
  const publish = useCallback(
    (patch: Patch) =>
      setState((previous) =>
        samePatch(previous, patch) ? previous : { ...previous, ...patch }
      ),
    [setState]
  );

  const setOn = useCallback(
    (next: boolean) =>
      setState((previous) =>
        previous.isOn === next
          ? previous
          : next
          ? { ...previous, isOn: true }
          : {
              ...previous,
              isOn: false,
              previewVisible: false,
              isBusy: false,
              request: null,
            }
      ),
    [setState]
  );

  const toggle = useCallback(() => setOn(!state.isOn), [setOn, state.isOn]);

  const setPanelOpen = useCallback(
    (next: boolean) => publish({ panelOpen: next }),
    [publish]
  );

  const setPreviewQuality = useCallback(
    (next: PreviewQualityChoice) => publish({ previewQuality: next }),
    [publish]
  );

  const setBackdropLook = useCallback(
    (patch: Partial<ObliqueBackdropLook>) =>
      setState((previous) => {
        const backdropLook = resolveBackdropLook({
          ...previous.backdropLook,
          ...patch,
        });
        return sameLook(previous.backdropLook, backdropLook)
          ? previous
          : { ...previous, backdropLook };
      }),
    [setState]
  );

  const resetLook = useCallback(
    () =>
      publish({
        backdropLook: BACKDROP_LOOK_DEFAULT,
        previewQuality: "standard",
      }),
    [publish]
  );

  /**
   * Another flight: the selection belongs to the old one and goes; the
   * engine loads the new flight and picks its image anew.
   */
  const setSeries = useCallback(
    (seriesId: string) =>
      setState((previous) =>
        previous.seriesId === seriesId
          ? previous
          : {
              ...previous,
              seriesId,
              selectedImageId: null,
              selectedCameraId: null,
              siblingIds: {},
              downloadUrl: null,
            }
      ),
    [setState]
  );

  /** the ribbon's commands; each gets a fresh sequence number */
  const sendRequest = useCallback(
    (command: ObliqueCommand) => {
      const seq = ++lastRequestSeq;
      setState((previous) => ({ ...previous, request: { ...command, seq } }));
    },
    [setState]
  );

  /** the engine took the command with this sequence number */
  const clearRequest = useCallback(
    (seq: number) =>
      setState((previous) =>
        previous.request?.seq === seq ? { ...previous, request: null } : previous
      ),
    [setState]
  );

  return {
    ...state,
    label: formatDirectionLabel(state.activeDirection, state.selectedImageId),
    imageLabel: formatImageLabel(
      state.activeDirection,
      state.selectedImageId,
      state.seriesOptions.length > 1
        ? activeSeriesOption(state.seriesId, state.seriesOptions)?.label
        : undefined
    ),
    publish,
    setOn,
    toggle,
    setPanelOpen,
    setPreviewQuality,
    setSeries,
    setBackdropLook,
    resetLook,
    sendRequest,
    clearRequest,
  };
};
