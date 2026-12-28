import { useContext, useMemo, useRef } from "react";
import {
  TopicMapStylingContext,
  TopicMapStylingDispatchContext,
} from "react-cismap/contexts/TopicMapStylingContextProvider";

/** one base map of the app's settings menu: a background and how to paint it */
interface BackgroundMode {
  title: string;
  /** paint of the background, e.g. "night" */
  mode: string;
  /** key into the app's `backgroundConfigurations` */
  layerKey: string;
}

export interface BackgroundChoice {
  /** the background's key, plus its paint when that is not the default one */
  id: string;
  title: string;
  /** what the choices painted differently have in common: the background's key */
  group: string;
}

const DEFAULT_MODE = "default";

const idOf = ({ layerKey, mode }: BackgroundMode): string =>
  mode === DEFAULT_MODE ? layerKey : `${layerKey}-${mode}`;

/**
 * The base maps the user can pick in the settings menu of a topic map, and a
 * way to pick one from code. Both go through the same context, so the menu
 * shows the choice and the app remembers it as if the user had made it.
 * Without a `TopicMapContextProvider` above there is nothing to choose.
 */
export const useBackgroundChoice = () => {
  const styling = useContext<typeof TopicMapStylingContext>(
    TopicMapStylingContext
  );
  const dispatch = useContext<typeof TopicMapStylingDispatchContext>(
    TopicMapStylingDispatchContext
  );
  const modes = styling?.backgroundModes as BackgroundMode[] | undefined;
  // the context makes new setters on every render; `choose` keeps its identity
  const latest = useRef({ modes, dispatch });
  latest.current = { modes, dispatch };

  return useMemo(
    () => ({
      list: (): BackgroundChoice[] =>
        (latest.current.modes ?? []).map((mode) => ({
          id: idOf(mode),
          title: mode.title,
          group: mode.layerKey,
        })),
      /** false when there is no base map with that id */
      choose: (id: string): boolean => {
        const mode = latest.current.modes?.find(
          (candidate) => idOf(candidate) === id
        );
        if (!mode) {
          return false;
        }
        latest.current.dispatch.setSelectedBackground(mode.layerKey);
        latest.current.dispatch.setNamedMapStyle(mode.mode);
        return true;
      },
    }),
    []
  );
};
