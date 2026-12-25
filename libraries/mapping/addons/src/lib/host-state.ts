import type { Store } from "redux";

/**
 * The host app's store, read and written by code that may not import it: its
 * state is unknown here, and a change goes in as a plain action.
 */

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** one slice of the host's state, or undefined on an app without it */
export const hostSlice = (
  store: Store,
  name: string
): Record<string, unknown> | undefined => {
  const state: unknown = store.getState();
  const slice = isRecord(state) ? state[name] : undefined;
  return isRecord(slice) ? slice : undefined;
};

/** the geoportal's UI mode (its `ui` slice); null on an app without modes */
export const uiModeOf = (store: Store): string | null => {
  const mode = hostSlice(store, "ui")?.["mode"];
  return typeof mode === "string" ? mode : null;
};

export const setUiMode = (store: Store, mode: string): void => {
  store.dispatch({ type: "ui/setUIMode", payload: mode });
};
