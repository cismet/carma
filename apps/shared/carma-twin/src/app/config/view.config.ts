import { twin } from "../twin";

export const DEFAULT_INITIAL_2D_VIEW_REF = twin.view.initial;

export const DEFAULT_HOME_VIEW_REF = twin.view.home;

export const DEFAULT_HOME_VIEW_2D = {
  pitch: 0,
  bearing: 0,
} as const;
