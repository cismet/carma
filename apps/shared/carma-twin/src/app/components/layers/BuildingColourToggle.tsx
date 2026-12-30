import { faHouseChimney } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

interface BuildingColourToggleProps {
  coloured: boolean;
  onToggle: (coloured: boolean) => void;
}

const BuildingColourToggle = ({
  coloured,
  onToggle,
}: BuildingColourToggleProps) => (
  <button
    type="button"
    className="hover:text-gray-500 text-gray-600 flex items-center justify-center"
    title={coloured ? "Gebäude nicht mehr einfärben" : "Gebäude einfärben"}
    aria-label="Gebäude einfärben"
    aria-pressed={coloured}
    data-test-id="colour-buildings-secondary-view"
    onClick={(e) => {
      e.stopPropagation();
      onToggle(!coloured);
    }}
  >
    <FontAwesomeIcon
      icon={faHouseChimney}
      className={coloured ? "!text-[#1677ff]" : ""}
    />
  </button>
);

export default BuildingColourToggle;
