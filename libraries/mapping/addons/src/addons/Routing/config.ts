import type { Positions } from "@carma-mapping/map-controls-layout";
import { ROUTE_BLUE, ROUTE_GRAY } from "@carma-mapping/routing";

import type { RouteMode } from "./routeMode";
import type { SpeedZoomConfig } from "./speedZoom";

export type RoutingConfig = {
  /**
   * where the recenter button sits while the follow is paused; default
   * topcenter, under the layer bar
   */
  recenterPosition?: Positions;
  /** default 20, which is after the layer bar's 10 */
  recenterOrder?: number;
  /** what the recenter button says; default "Zentrieren" */
  recenterLabel?: string;
  /**
   * where the card with the next instruction sits while navigating; default
   * bottomcenter, at the bottom of the map
   */
  instructionPosition?: Positions;
  /** default 10 */
  instructionOrder?: number;
  /**
   * The card warns of a second turn close behind the next one ("dann links
   * abbiegen") when the stretch between the two is shorter than this, in
   * meters; default 150
   */
  thenWithinMeters?: number;
  /**
   * ... and the user is closer to the next turn than this, in meters;
   * default 300, so the warning is not up for a whole kilometer
   */
  thenAnnounceMeters?: number;
  /**
   * the zoom the map goes to on the route, in MapLibre's 512 px tile zoom,
   * the unit of `map.easeTo`; the geoportal's URL hash is written in the
   * Leaflet convention and shows this value plus one. Default 18, close in
   * the way a navigation app is (the map allows 22)
   */
  zoom?: number;
  /** camera tilt in degrees; default 30, 0 is flat */
  pitch?: number;
  /** how far along the route the bearing looks, in meters; default 10 */
  lookAheadMeters?: number;
  /** how long the camera takes to get on or off the route, in ms; default 1200 */
  duration?: number;
  /**
   * how long the camera takes to move to each position fix, in ms; default
   * 1000, about one fix interval, so one move runs into the next and the map
   * goes at the user's pace rather than in hops
   */
  followDuration?: number;
  /**
   * how far off the route a fix may be and still be snapped onto it, in
   * meters; default 30. Further off, the camera follows the fix as it is
   */
  snapToleranceMeters?: number;
  /** how close to the end counts as arrived, in meters; default 15 */
  arrivalMeters?: number;
  /**
   * how long the "Ziel erreicht" card stays before the camera flattens and
   * the navigation ends, in ms; default 4000. 0 ends it at once
   */
  arrivalCardMs?: number;
  /**
   * keep the screen on while a navigation runs (the Screen Wake Lock API);
   * default true. Nothing happens where the browser has no wake lock
   */
  wakeLock?: boolean;
  /**
   * a short buzz when a turn is right ahead, a long one on arrival; default
   * true. Android only: iOS has no `navigator.vibrate`
   */
  vibrate?: boolean;
  /**
   * the zoom follows the speed, per mode, as bands of km/h (see
   * `speedZoom.ts`); default car and bike, on foot the zoom stays. `false`
   * keeps `zoom` at every speed
   */
  speedZoom?: SpeedZoomConfig;
  /**
   * how long without a fix counts as a lost signal, in ms; default 5000. The
   * card says "GPS-Signal schwach", and the arrow and the camera go on along
   * the route at the last speed
   */
  gpsLossMs?: number;
  /** how long they go on like that before they stop and wait, in ms; default 20000 */
  coastMs?: number;
  /**
   * a fix less accurate than this, in meters, is not used to move the camera
   * or the arrow, and the card says the signal is weak; default 50
   */
  poorAccuracyMeters?: number;
  /**
   * offer to resume a navigation after a reload (the route is kept in the
   * tab's `sessionStorage`); default true
   */
  resume?: boolean;
  /** how old a saved navigation may be and still be offered, in ms; default 2 h */
  resumeMaxAgeMs?: number;
  /**
   * off the route but getting closer to it over this many fixes in a row: the
   * user is on their way back (a corner cut, a square crossed), and no new
   * route is asked for meanwhile; default 3
   */
  approachFixes?: number;
  /** the stretch still ahead of the user; default the shared route blue */
  aheadColor?: string;
  /** the stretch already driven; default the shared route gray */
  travelledColor?: string;
  /**
   * When the host's controls go off the screen for the duration of a
   * navigation, so the map is all there is (plus the navigation's own row
   * and the recenter button). "mobile" (default): on phones and tablets, by
   * user agent; "always"; "never".
   */
  mapOnly?: MapOnlyMode;
  /**
   * Asking for a new route once the user has clearly left the one being
   * driven, from where they are to the same destination by the same mode.
   * `false` switches it off; an object overrides the defaults per mode
   * (`DEFAULT_REROUTE`), value by value.
   */
  reroute?: false | Partial<Record<RouteMode, RerouteSettings>>;
};

export type MapOnlyMode = "mobile" | "always" | "never";

/** when a navigation asks for a new route, for one mode */
export type RerouteSettings = {
  /**
   * how far off the route a fix has to be to count as "left", in meters;
   * never below `snapToleranceMeters`, nor below the fix's own accuracy
   */
  meters?: number;
  /**
   * how many such fixes in a row before a request goes out; one fix back on
   * the route starts the count over, so the scatter at a corner is no detour
   */
  afterFixes?: number;
  /** the least time between the start of two requests, in ms */
  cooldownMs?: number;
};

/**
 * Per mode, because the modes leave a route differently. On foot the fixes
 * scatter most (house fronts, narrow streets) and 30 m take half a minute,
 * so the addon waits longer before it believes a detour; a car is 50 m off in
 * three seconds and the driver wants the new way before the next junction.
 * `transit` is routed as a car trip today (`travelModeOf`) and goes with it.
 */
export const DEFAULT_REROUTE: Record<RouteMode, Required<RerouteSettings>> = {
  walk: { meters: 30, afterFixes: 4, cooldownMs: 15000 },
  wheelchair: { meters: 30, afterFixes: 4, cooldownMs: 15000 },
  bike: { meters: 40, afterFixes: 3, cooldownMs: 10000 },
  car: { meters: 50, afterFixes: 2, cooldownMs: 8000 },
  transit: { meters: 50, afterFixes: 2, cooldownMs: 8000 },
};

/**
 * What the card says while the new route is on its way, in place of a turn
 * that belongs to the route the user just left.
 */
export const REROUTING_LABEL = "Route wird neu berechnet…";

/**
 * How long the rerouting card stays up at least, in ms. The service mostly
 * answers within a few hundred milliseconds, and a card that flashes for one
 * frame reads as a glitch rather than as "the route changed": the old line
 * goes, the card says why, and then the new line comes.
 */
export const MIN_REROUTING_MS = 1500;

/**
 * What the info box note says in front of the numbers while a navigation runs
 * ("noch 6 Min · 2,1 km"), so the countdown is not mistaken for the whole
 * route's summary. A constant rather than config: no route has wanted another
 * word yet.
 */
export const REMAINING_PREFIX = "noch";

export const DEFAULT_RECENTER_POSITION: Positions = "topcenter";
export const DEFAULT_RECENTER_ORDER = 20;
export const DEFAULT_RECENTER_LABEL = "Zentrieren";
export const DEFAULT_INSTRUCTION_POSITION: Positions = "bottomcenter";
export const DEFAULT_INSTRUCTION_ORDER = 10;
export const DEFAULT_THEN_WITHIN_METERS = 150;
export const DEFAULT_THEN_ANNOUNCE_METERS = 300;
export const DEFAULT_ZOOM = 18;
export const DEFAULT_PITCH = 30;
export const DEFAULT_LOOK_AHEAD_METERS = 10;
export const DEFAULT_DURATION = 1200;
export const DEFAULT_FOLLOW_DURATION = 1000;
export const DEFAULT_SNAP_TOLERANCE_METERS = 30;
export const DEFAULT_ARRIVAL_METERS = 15;
export const DEFAULT_ARRIVAL_CARD_MS = 4000;
export const DEFAULT_WAKE_LOCK = true;
export const DEFAULT_VIBRATE = true;
export const DEFAULT_GPS_LOSS_MS = 5000;
export const DEFAULT_COAST_MS = 20000;
export const DEFAULT_POOR_ACCURACY_METERS = 50;
export const DEFAULT_RESUME = true;
export const DEFAULT_RESUME_MAX_AGE_MS = 2 * 60 * 60 * 1000;
export const DEFAULT_APPROACH_FIXES = 3;

/** what the card says above the turn while the signal is weak or gone */
export const WEAK_SIGNAL_LABEL = "GPS-Signal schwach";

/** what the card says on arrival, above the destination's name */
export const ARRIVAL_LABEL = "Ziel erreicht";
export const DEFAULT_AHEAD_COLOR = ROUTE_BLUE;
export const DEFAULT_TRAVELLED_COLOR = ROUTE_GRAY;
export const DEFAULT_MAP_ONLY: MapOnlyMode = "mobile";
