import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { faPenToSquare } from "@fortawesome/free-solid-svg-icons";
import { nameMap } from "react-cismap/commons/Icon";

const cismapIcons = nameMap as Record<string, IconDefinition>;

type ActionIcon = "search-location" | "info" | "external-link-square" | "edit";

interface Glyph {
  icon: IconDefinition;
  fontSize: number;
  dx?: number;
  dy?: number;
}

// Solid glyphs fill their box and look bigger than outline glyphs at the same
// font size; these sizes and shifts make all four read the same size.
const GLYPHS: Record<ActionIcon, Glyph> = {
  "search-location": {
    icon: cismapIcons["search-location"],
    fontSize: 20.5,
    dx: 0.3,
    dy: 0.3,
  },
  info: { icon: cismapIcons.info, fontSize: 18.6 },
  "external-link-square": {
    icon: cismapIcons["external-link-square"],
    fontSize: 18.3,
  },
  // centers the square, not the pen sticking out of it
  edit: { icon: faPenToSquare, fontSize: 19, dx: 1.6, dy: -1 },
};

interface ActionButtonProps {
  // InfoBox reads these props to build its big mobile buttons
  iconname: ActionIcon;
  tooltip: string;
  onClick?: () => void;
  href?: string;
  target?: string;
}

export const InfoBoxActionButton = ({
  iconname,
  tooltip,
  onClick,
  href,
  target,
}: ActionButtonProps) => {
  const { icon, fontSize, dx = 0, dy = 0 } = GLYPHS[iconname];
  const glyph = (
    <FontAwesomeIcon
      icon={icon}
      style={{ fontSize, transform: `translate(${dx}px, ${dy}px)` }}
    />
  );
  if (href) {
    return (
      <a
        className="ls-infobox-action"
        href={href}
        target={target}
        rel="noopener noreferrer"
        title={tooltip}
        aria-label={tooltip}
      >
        {glyph}
      </a>
    );
  }
  return (
    <button
      type="button"
      className="ls-infobox-action"
      onClick={onClick}
      title={tooltip}
      aria-label={tooltip}
    >
      {glyph}
    </button>
  );
};
