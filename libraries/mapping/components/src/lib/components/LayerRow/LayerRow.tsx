import {
  getInteractionButtons,
  type InteractionButton,
  type Layer,
} from "@carma-mapping/layers";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faX } from "@fortawesome/free-solid-svg-icons";
import { Tooltip } from "antd";

import { LayerButton } from "../LayerButton";
import { LayerIcon } from "../LayerIcon";
import { getLayerToolActionButtonClassName } from "./layer-tool-action-button-style";
import { getLayerRowElementId } from "./useFilterBackground";
import "./LayerRow.css";

export type LayerRowProps = {
  layer: Layer;
  /** the interaction button whose panel is open, lit blue */
  activeButtonId?: string | null;
  /**
   * A click on an interaction button that brings no `onClick` of its own,
   * i.e. one that opens or closes its panel. The host owns which panel is up.
   */
  onInteractionButtonClick?: (button: InteractionButton) => void;
  onRowClick?: () => void;
  /** shows the ✕ when given */
  onClose?: () => void;
  className?: string;
};

/**
 * One row of a layer bar, the way the geoportal draws it: the layer's icon,
 * its title and its interaction buttons. Presentational: which panel is open
 * and what a click does come from the host, so a host without the geoportal's
 * store can show the same row. The wrapper carries `layer-<id>`, which
 * `useFilterBackground` measures to join an open panel to the row.
 */
export const LayerRow = ({
  layer,
  activeButtonId,
  onInteractionButtonClick,
  onRowClick,
  onClose,
  className,
}: LayerRowProps) => {
  const interactionButtons = getInteractionButtons(layer.interactionButtons);
  return (
    <div id={getLayerRowElementId(layer.id)} className={className}>
      <LayerButton
        useShadow={false}
        classNames={[
          "carma-layer-row-shadow",
          "pl-3",
          "pr-2",
          !layer.visible && "opacity-50",
          onRowClick ? "cursor-pointer" : "cursor-default",
        ].filter((name): name is string => Boolean(name))}
        onClick={(e) => {
          e.stopPropagation();
          onRowClick?.();
        }}
        // keeps the shadow after the click, as the geoportal's row does
        onMouseDown={(e) => e.preventDefault()}
      >
        <LayerIcon layer={layer} fallbackIcon={layer.icon} />
        <span className="text-base ml-1 whitespace-nowrap">{layer.title}</span>
        {interactionButtons.map((btn) => {
          const isActive = activeButtonId === btn.id;
          const button = (
            <button
              key={btn.id}
              type="button"
              id={`layerInteractionButton-${layer.id}-${btn.id}`}
              className={getLayerToolActionButtonClassName(isActive)}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (btn.onClick) {
                  btn.onClick();
                  return;
                }
                onInteractionButtonClick?.(btn);
              }}
            >
              {btn.icon}
            </button>
          );
          return btn.tooltip ? (
            <Tooltip key={btn.id} title={btn.tooltip}>
              {button}
            </Tooltip>
          ) : (
            button
          );
        })}
        {onClose && (
          <button
            type="button"
            id={`removeLayerButton-${layer.id}`}
            className="hover:text-gray-500 text-gray-600 px-1.5 flex items-center justify-center"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }}
          >
            <FontAwesomeIcon icon={faX} className="text-xs" />
          </button>
        )}
      </LayerButton>
    </div>
  );
};
