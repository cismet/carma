import {
  createElement,
  lazy,
  Suspense,
  type ComponentType,
  type FunctionComponent,
} from "react";

/**
 * An addon component that is loaded the first time a route mounts it.
 *
 * The registry names every addon, so importing the components directly put
 * all of them, and everything they bring (three scenes, the shadow date
 * stack, chart code), into the chunk every route evaluates before its map
 * comes up. Only the addons that shape the first map stay direct imports.
 *
 * Each wrapper has its own `Suspense` with nothing as fallback: while the
 * code loads the addon is simply not there yet, and the rest of the app does
 * not suspend with it.
 */
export const lazyAddon = <P extends object>(
  load: () => Promise<ComponentType<P>>
): FunctionComponent<P> => {
  const Lazy = lazy(() => load().then((component) => ({ default: component })));
  const LazyAddon: FunctionComponent<P> = (props) =>
    createElement(
      Suspense,
      { fallback: null },
      // lazy() types its result with ref-aware props, which a generic P does
      // not overlap under strict settings; it renders the same component.
      createElement(Lazy as unknown as ComponentType<P>, props)
    );
  return LazyAddon;
};
