import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";

import {
  FLOW_FIELD_ICON_COLOR,
  useFlowFieldActions,
  type FlowVolumeInfo,
} from "@carma-mapping/addons";
import type { FeatureInfo } from "@carma-mapping/utils";

import {
  getSelectedFeature,
  setSelectedFeature,
} from "../store/slices/features";

/** the info box feature a clicked wind volume becomes */
export const FLOW_VOLUME_FEATURE_ID = "flow-field-volume";

const metres = (value: number): string =>
  value.toLocaleString("de-DE", { maximumFractionDigits: 0 });
const speed = (value: number): string =>
  value.toLocaleString("de-DE", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

/** what the strokes are coloured by, and how; see `legendHtml` */
type Coloring = {
  bySpeed: boolean;
  /** the ramp in use; fewer than two colours means one plain colour */
  colors: string[];
  /** the speed of the last colour, when coloured by speed */
  topSpeedMps: number;
};

/** a colour from the card or the tuning panel, as far as CSS needs it */
const cssColor = (value: string): string =>
  value.replace(/[^#a-zA-Z0-9(),.% ]/g, "");

/** colours cage's strokes take from a ramp at most; the rest are dropped */
const MAX_RAMP_STOPS = 4;

/** white text on a dark block, black on a light one; black when unsure */
const textOn = (color: string): string => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return "black";
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 140 ? "white" : "black";
};

/**
 * The legend strip in the box's header, as the rain hazard maps have it: one
 * block per colour of the ramp, with the speed or height that colour stands
 * for. Cage spreads the colours evenly from 0 to the last one's value, and
 * anything beyond keeps the last colour.
 */
const legendHtml = (info: FlowVolumeInfo, coloring: Coloring): string => {
  const colors = coloring.colors.slice(0, MAX_RAMP_STOPS).map(cssColor);
  if (colors.length < 2) return "";
  const last = colors.length - 1;
  const top = coloring.bySpeed ? coloring.topSpeedMps : info.topM;
  const label = (i: number): string => {
    const value = (top * i) / last;
    if (!coloring.bySpeed) return `${metres(value)} m`;
    return `${i === last ? "≥ " : ""}${speed(value)} m/s`;
  };
  const cells = colors
    .map(
      (color, i) =>
        `<td style="text-align:center;background:${color};` +
        `color:${textOn(color)};padding:0 3px">${label(i)}</td>`
    )
    .join("");
  return (
    `<table style="width:calc(100% + 3px);margin-left:-3px">` +
    `<tbody><tr>${cells}</tr></tbody></table>`
  );
};

/**
 * What the box says about a wind volume: the legend of the colours the
 * strokes are drawn with right now as its header, the card's title, the
 * height the volume reaches, the fastest wind and the speed 98 % of its air
 * stays under.
 */
const featureOf = (
  info: FlowVolumeInfo,
  title: string,
  coloring: Coloring
): FeatureInfo => ({
  id: FLOW_VOLUME_FEATURE_ID,
  showMarker: false,
  properties: {
    // a ramp of one colour has nothing to explain: the plain header then
    header: legendHtml(info, coloring) || "Windfeld 3D",
    // the blue of the layer row's icon
    headerColor: FLOW_FIELD_ICON_COLOR,
    title,
    additionalInfo: `bis ${metres(
      info.topM
    )} m über dem Gelände\nWind bis ${speed(
      info.maxSpeedMps
    )} m/s, fast überall unter ${speed(info.typicalSpeedMps)} m/s`,
  },
});

/**
 * Shows the wind volume whose box was clicked in the geoportal's info box,
 * and drops it from the flow-field channel when the box moved on.
 *
 * Same shape as `useVehicleAnimationInfoBox`: the addon cannot reach the
 * store, so it writes the picked volume into its channel and this hook turns
 * it into the `features` slice's selected feature.
 */
export function useFlowFieldInfoBox() {
  const dispatch = useDispatch();
  const selectedFeature = useSelector(getSelectedFeature);
  const { title, volume, pickedVolume, setPickedVolume } =
    useFlowFieldActions();

  // the colouring as values, so the box is redrawn exactly when it changes:
  // the row's colour switch or the tuning panel. Same rules as the panel's.
  const bySpeed = volume?.colorBy === "speed";
  const rampKey = (bySpeed ? volume?.speedColors : volume?.heightColors)?.join(
    "|"
  );
  const cardTopSpeedMps = volume?.maxSpeedMps;

  const boxShowsVolume = selectedFeature?.id === FLOW_VOLUME_FEATURE_ID;
  /** whether the box has shown the picked volume yet; the store lags a render */
  const shownRef = useRef(false);
  if (boxShowsVolume) shownRef.current = true;
  if (pickedVolume === null) shownRef.current = false;

  // a volume was picked, or its colouring changed while it is shown: show it
  useEffect(() => {
    if (!pickedVolume) return;
    const topSpeedMps =
      cardTopSpeedMps !== undefined &&
      Number.isFinite(cardTopSpeedMps) &&
      cardTopSpeedMps > 0
        ? cardTopSpeedMps
        : pickedVolume.typicalSpeedMps;
    dispatch(
      setSelectedFeature(
        featureOf(pickedVolume, title, {
          bySpeed,
          colors: rampKey ? rampKey.split("|") : [],
          topSpeedMps,
        })
      )
    );
  }, [dispatch, pickedVolume, title, bySpeed, rampKey, cardTopSpeedMps]);

  // the animation went off the map: a box still showing its volume closes
  useEffect(() => {
    if (pickedVolume === null && boxShowsVolume) {
      dispatch(setSelectedFeature(null));
    }
  }, [dispatch, pickedVolume, boxShowsVolume]);

  // the box was closed, or shows something else now: forget the pick
  useEffect(() => {
    if (pickedVolume !== null && !boxShowsVolume && shownRef.current) {
      setPickedVolume(null);
    }
  }, [pickedVolume, boxShowsVolume, setPickedVolume]);
}

/** Mounts the hook where it stays mounted while the controls are hidden. */
export const FlowFieldInfoBoxSync = () => {
  useFlowFieldInfoBox();
  return null;
};
