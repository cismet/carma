import {
  memo,
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
} from "react";
import type { ControlBoxes } from "../control-boxes";
import type { ControlRegistry, ControlSlot } from "../control-registry";
import { filterControls, sortControls } from "../utils/controlHelper";
import { DEFAULT_CONTROL_STYLE_OPTIONS } from "./control-styles";

interface ControlRendererProps {
  registry: ControlRegistry;
  /** told which element each position's controls are rendered into */
  boxes?: ControlBoxes;
}

interface ControlSlotContentProps {
  registry: ControlRegistry;
  id: number;
}

// Registry changes come from `Control` effects. A state setter keeps each
// update in the lane of those effects, so it commits together with the other
// effect updates; useSyncExternalStore would force an extra sync commit.
function useRegistryValue<T>(
  subscribe: (listener: () => void) => () => void,
  read: () => T
): T {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const sync = () => setValue(() => read());
    const unsubscribe = subscribe(sync);
    sync();
    return unsubscribe;
  }, [subscribe, read]);
  return value;
}

const ControlSlotContent = memo(function ControlSlotContent({
  registry,
  id,
}: ControlSlotContentProps) {
  const subscribe = useCallback(
    (listener: () => void) => registry.subscribeContent(id, listener),
    [registry, id]
  );
  const getContent = useCallback(() => registry.getContent(id), [registry, id]);
  return <>{useRegistryValue(subscribe, getContent)}</>;
});

/**
 * A hidden control gets `display: none`, which takes it off the screen without
 * unmounting it. The side groups have no item style of their own; `contents`
 * keeps their flex layout as if there were no wrapper.
 */
const slotStyle = (
  control: ControlSlot,
  base: CSSProperties = { display: "contents" }
): CSSProperties => (control.hidden ? { ...base, display: "none" } : base);

function ControlRenderer({ registry, boxes }: ControlRendererProps) {
  const controls = useRegistryValue(registry.subscribeSlots, registry.getSlots);
  const { renderer } = DEFAULT_CONTROL_STYLE_OPTIONS;
  const topLeftControls = controls
    .filter((c) => filterControls(c, "topleft"))
    .sort(sortControls);
  const topRightControls = controls
    .filter((c) => filterControls(c, "topright"))
    .sort(sortControls);
  const topCenterControls = controls
    .filter((c) => filterControls(c, "topcenter"))
    .sort(sortControls);
  const bottomLeftControls = controls
    .filter((c) => filterControls(c, "bottomleft"))
    .sort(sortControls);
  const bottomRightControls = controls
    .filter((c) => filterControls(c, "bottomright"))
    .sort(sortControls);
  const bottomCenterControls = controls
    .filter((c) => filterControls(c, "bottomcenter"))
    .sort(sortControls);
  const hasBottomLeftControls = bottomLeftControls.length > 0;
  const bottomContainerStyle = {
    ...renderer.bottomContainer,
    justifyContent: hasBottomLeftControls ? "space-between" : "flex-end",
  };

  return (
    <>
      {topLeftControls.length > 0 && (
        <div style={renderer.topLeft} ref={boxes?.containerRef("topleft")}>
          {topLeftControls.map((control) => (
            <div key={control.id} style={slotStyle(control)}>
              <ControlSlotContent registry={registry} id={control.id} />
            </div>
          ))}
        </div>
      )}

      {topRightControls.length > 0 && (
        <div style={renderer.topRight} ref={boxes?.containerRef("topright")}>
          {topRightControls.map((control) => (
            <div key={control.id} style={slotStyle(control)}>
              <ControlSlotContent registry={registry} id={control.id} />
            </div>
          ))}
        </div>
      )}

      {topCenterControls.length > 0 && (
        <div style={renderer.topCenter} ref={boxes?.containerRef("topcenter")}>
          {topCenterControls.map((control) => (
            <div
              style={slotStyle(control, renderer.topCenterItem)}
              key={control.id}
            >
              <ControlSlotContent registry={registry} id={control.id} />
            </div>
          ))}
        </div>
      )}

      {(bottomLeftControls.length > 0 ||
        bottomRightControls.length > 0 ||
        bottomCenterControls.length > 0) && (
        <div style={bottomContainerStyle}>
          {hasBottomLeftControls && (
            <div
              style={renderer.bottomLeft}
              ref={boxes?.containerRef("bottomleft")}
            >
              {bottomLeftControls.map((control) => (
                <div key={control.id} style={slotStyle(control)}>
                  <ControlSlotContent registry={registry} id={control.id} />
                </div>
              ))}
            </div>
          )}

          {bottomCenterControls.length > 0 && (
            <div
              style={renderer.bottomCenter}
              ref={boxes?.containerRef("bottomcenter")}
            >
              {bottomCenterControls.map((control) => (
                <div
                  style={slotStyle(control, renderer.bottomCenterItem)}
                  key={control.id}
                >
                  <ControlSlotContent registry={registry} id={control.id} />
                </div>
              ))}
            </div>
          )}

          {bottomRightControls.length > 0 && (
            <div
              style={renderer.bottomRight}
              ref={boxes?.containerRef("bottomright")}
            >
              {bottomRightControls.map((control) => (
                <div key={control.id} style={slotStyle(control)}>
                  <ControlSlotContent registry={registry} id={control.id} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export default ControlRenderer;
