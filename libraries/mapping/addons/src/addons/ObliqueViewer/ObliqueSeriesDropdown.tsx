import { useState, type CSSProperties } from "react";
import { Dropdown } from "antd";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown, faChevronUp } from "@fortawesome/free-solid-svg-icons";

import type { ObliqueSeriesOption } from "./oblique-actions";
import { strings } from "./strings.de";

/**
 * The flight's year in the row, a dropdown when there is more than one.
 * It sits inside the layer bar's button, so its clicks stop here: the row
 * would otherwise open the ribbon as well.
 */
export const ObliqueSeriesDropdown = ({
  options,
  activeId,
  disabled,
  onSelect,
  style,
}: {
  options: readonly ObliqueSeriesOption[];
  activeId: string | undefined;
  disabled: boolean;
  onSelect: (id: string) => void;
  style?: CSSProperties;
}) => {
  const [open, setOpen] = useState(false);
  const active = options.find(({ id }) => id === activeId);
  return (
    <Dropdown
      trigger={["click"]}
      disabled={disabled}
      open={open}
      onOpenChange={setOpen}
      menu={{
        selectedKeys: activeId ? [activeId] : [],
        items: options.map((option) => ({
          key: option.id,
          label: (
            <span className="flex items-baseline gap-2">
              <span className="tabular-nums">{option.label}</span>
              <span className="text-xs text-gray-500">{option.title}</span>
            </span>
          ),
        })),
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation();
          if (key !== activeId) onSelect(key);
        },
      }}
    >
      <span
        className="inline-flex items-center gap-1 tabular-nums"
        style={style}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={strings.seriesTooltip}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          e.stopPropagation();
          if (!disabled) setOpen((current) => !current);
        }}
      >
        {active?.label ?? "…"}
        <FontAwesomeIcon
          icon={open ? faChevronUp : faChevronDown}
          style={{ fontSize: "8px" }}
        />
      </span>
    </Dropdown>
  );
};
