import {
  resolveTilesPoolGuarantee,
  resolveTilesPoolShare,
} from "../../core/tile-cache-policy";

/**
 * Decision: TILES_COVERAGE.md#resident-cache-ceiling-policy.
 * All 3D tilesets of one window share one cache budget. A window that has
 * lost focus for a while keeps only what it draws, so windows the user is not
 * working in do not hold memory for views nobody looks at.
 */

/** How long a window stays unfocused before its tilesets drop unused tiles. */
export const UNFOCUSED_TRIM_DELAY_MS = 5_000;

export type TilesWindowPoolMember = Readonly<{
  /** Bytes the member's cache holds now, admitted predictions included. */
  cachedBytes: () => number;
  /**
   * Weight of the member's guaranteed part of the budget (normalised
   * `cachePriority`, 1 when absent).
   */
  priority?: () => number;
  /** The pool changed: re-read the share and the trim state. */
  refresh: () => void;
}>;

type TilesWindowPool = {
  members: Map<object, TilesWindowPoolMember>;
  trimmed: boolean;
  trimTimer: number;
  listening: boolean;
};

const pool: TilesWindowPool = {
  members: new Map(),
  trimmed: false,
  trimTimer: 0,
  listening: false,
};

const refreshAll = () => {
  for (const member of [...pool.members.values()]) member.refresh();
};

const windowHasFocus = () =>
  document.visibilityState !== "hidden" && document.hasFocus();

const setTrimmed = (trimmed: boolean) => {
  if (pool.trimmed === trimmed) return;
  pool.trimmed = trimmed;
  refreshAll();
};

const handleFocusLeft = () => {
  window.clearTimeout(pool.trimTimer);
  // Focus moving into an iframe of this page blurs the window but keeps
  // `document.hasFocus()`; only a window that is still unfocused trims.
  pool.trimTimer = window.setTimeout(() => {
    pool.trimTimer = 0;
    if (!windowHasFocus()) setTrimmed(true);
  }, UNFOCUSED_TRIM_DELAY_MS);
};

const handleFocusReturned = () => {
  window.clearTimeout(pool.trimTimer);
  pool.trimTimer = 0;
  setTrimmed(false);
};

const handleVisibility = () => {
  if (document.visibilityState === "hidden") handleFocusLeft();
  else if (document.hasFocus()) handleFocusReturned();
};

const listen = () => {
  if (
    pool.listening ||
    typeof window === "undefined" ||
    typeof document === "undefined"
  )
    return;
  pool.listening = true;
  // Only a real focus change trims; a window is never trimmed on arrival.
  window.addEventListener("blur", handleFocusLeft);
  window.addEventListener("focus", handleFocusReturned);
  document.addEventListener("visibilitychange", handleVisibility);
};

const stopListening = () => {
  if (!pool.listening) return;
  pool.listening = false;
  window.removeEventListener("blur", handleFocusLeft);
  window.removeEventListener("focus", handleFocusReturned);
  document.removeEventListener("visibilitychange", handleVisibility);
  window.clearTimeout(pool.trimTimer);
  pool.trimTimer = 0;
  pool.trimmed = false;
};

/** Joins the window pool; true only for the call that actually joined. */
export const joinTilesWindowPool = (
  owner: object,
  member: TilesWindowPoolMember
): boolean => {
  if (pool.members.has(owner)) return false;
  pool.members.set(owner, member);
  listen();
  // A newcomer claims its guaranteed part: the others re-read their shares.
  for (const [key, other] of [...pool.members])
    if (key !== owner) other.refresh();
  return true;
};

export const leaveTilesWindowPool = (owner: object) => {
  if (!pool.members.delete(owner)) return;
  if (pool.members.size === 0) stopListening();
  // The others may use what the leaving tileset held.
  else refreshAll();
};

/** Bytes the window's other tilesets hold next to `owner`. */
export const tilesWindowOthersCachedBytes = (owner: object): number => {
  let othersCachedBytes = 0;
  for (const [key, member] of pool.members)
    if (key !== owner) othersCachedBytes += member.cachedBytes();
  return othersCachedBytes;
};

const memberPriority = (member: TilesWindowPoolMember) =>
  member.priority?.() ?? 1;

/** The owner's guaranteed part of `budgetBytes`, by priority. */
export const tilesWindowGuaranteedBytes = (
  owner: object,
  budgetBytes: number
): number => {
  const own = pool.members.get(owner);
  if (!own) return 0;
  let totalPriority = 0;
  for (const member of pool.members.values())
    totalPriority += memberPriority(member);
  return resolveTilesPoolGuarantee({
    budgetBytes,
    priority: memberPriority(own),
    totalPriority,
  });
};

/** What the owner may hold of `budgetBytes` next to the other tilesets. */
export const resolveTilesWindowShare = (
  owner: object,
  budgetBytes: number
): number =>
  resolveTilesPoolShare({
    budgetBytes,
    othersCachedBytes: tilesWindowOthersCachedBytes(owner),
    guaranteedBytes: tilesWindowGuaranteedBytes(owner, budgetBytes),
  });

/** Bytes all tilesets of the window hold together. */
export const tilesWindowCachedBytes = (): number => {
  let total = 0;
  for (const member of pool.members.values()) total += member.cachedBytes();
  return total;
};

/** The window has been unfocused long enough to keep only what it draws. */
export const isTilesWindowTrimmed = () => pool.trimmed;

/** Asks every member except `owner` to re-read its share. */
export const refreshTilesWindowPool = (owner: object) => {
  for (const [key, member] of [...pool.members])
    if (key !== owner) member.refresh();
};
