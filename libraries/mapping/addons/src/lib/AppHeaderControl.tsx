import {
  Fragment,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  AddonHeaderSlotContext,
  type AddonHeaderEntry,
} from "@carma-mapping/contexts";

/**
 * Surface 5 of `ADDON-UI.md`: a button in the app header. The addon renders
 * `<AppHeaderControl>` with its button as the child, the same way it renders
 * `<Control>` for the control column; the host app renders
 * `<AppHeaderControls />` where its header has room. Like the control
 * column, the header holds on/off switches only.
 */
export const AppHeaderControl = ({
  order,
  children,
}: {
  /** position among the header's addon buttons, ascending from the left */
  order: number;
  children: ReactNode;
}) => {
  const registry = useContext(AddonHeaderSlotContext);
  const idRef = useRef<number | null>(null);

  // a parent re-render hands over a new `children` element on every pass;
  // the registry passes it on to the outlet only
  useEffect(() => {
    if (!registry) return;
    if (idRef.current === null) {
      idRef.current = registry.register(order, children);
    } else {
      registry.update(idRef.current, order, children);
    }
  }, [registry, order, children]);

  useEffect(
    () => () => {
      if (!registry || idRef.current === null) return;
      registry.unregister(idRef.current);
      idRef.current = null;
    },
    [registry]
  );

  return null;
};

const NO_ENTRIES: readonly AddonHeaderEntry[] = [];
const noSubscribe = () => () => undefined;
const noEntries = () => NO_ENTRIES;

/** the host app's outlet for the addons' header buttons, in their order */
export const AppHeaderControls = () => {
  const registry = useContext(AddonHeaderSlotContext);
  const entries = useSyncExternalStore(
    registry?.subscribe ?? noSubscribe,
    registry?.getEntries ?? noEntries
  );
  return (
    <>
      {entries.map((entry) => (
        <Fragment key={entry.id}>{entry.node}</Fragment>
      ))}
    </>
  );
};
