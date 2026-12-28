import { useContext } from "react";
import CustomizationContextProvider from "react-cismap/contexts/CustomizationContextProvider";
import { FeatureCollectionContext } from "react-cismap/contexts/FeatureCollectionContextProvider";
import { UIDispatchContext } from "react-cismap/contexts/UIContextProvider";
import DefaultSettingsPanel from "react-cismap/topicmaps/menu/DefaultSettingsPanel";
import ModalApplicationMenu from "react-cismap/topicmaps/menu/ModalApplicationMenu";
import Section from "react-cismap/topicmaps/menu/Section";
import { Form } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faXmark } from "@fortawesome/free-solid-svg-icons";
import { getApplicationVersion } from "@carma-commons/utils";
import versionData from "../version.json";
import type { LeerstandStatus } from "./helper/status";
import { STATUS_STYLE } from "./helper/status";
import { FilterUI } from "./components/FilterUI";
import { PreviewMap } from "./components/PreviewMap";
import { WideFooter } from "./components/datasheetParts";
import type { LeerstandFilter } from "./helper/filter";
import type { LeerstandFeatureCollection } from "./types/leerstand";
import type { Lookups } from "./types/lookups";

const statusDot = (status: LeerstandStatus, size: number) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    style={{ verticalAlign: "middle" }}
  >
    <circle
      cx="12"
      cy="12"
      r="8"
      fill={STATUS_STYLE[status].fill}
      stroke={STATUS_STYLE[status].stroke}
      strokeWidth="3"
      opacity="0.85"
    />
  </svg>
);

const previewSVG = (size: number) => statusDot("leer", size * 1.3);

interface MenuProps {
  showBaudenkmale: boolean;
  onShowBaudenkmaleChange: (show: boolean) => void;
  filter: LeerstandFilter;
  onFilterChange: (filter: LeerstandFilter) => void;
  filtered?: LeerstandFeatureCollection;
  shownCount: number;
  lookups?: Lookups;
}

const filterHeader = (found: number, shown: number) =>
  `Filter (${found} ${
    found === 1 ? "Ladenlokal" : "Ladenlokale"
  } gefunden, davon ${shown} in der Karte)`;

export const Menu = ({
  showBaudenkmale,
  onShowBaudenkmaleChange,
  filter,
  onFilterChange,
  filtered,
  shownCount,
  lookups,
}: MenuProps) => {
  const featureCollectionContext = useContext(FeatureCollectionContext) as
    | Record<string, unknown>
    | undefined;
  const { setAppMenuVisible } = useContext(UIDispatchContext) as {
    setAppMenuVisible: (visible: boolean) => void;
  };
  const settingsFeatureCollectionContext = {
    ...featureCollectionContext,
    filterFunction: () => filtered?.features ?? [],
  };

  return (
    <CustomizationContextProvider customizations={{}}>
      <ModalApplicationMenu
        menuIcon="bars"
        menuTitle={
          <>
            Einstellungen
            <button
              type="button"
              className="ls-ds-x ls-menu-x"
              onClick={() => setAppMenuVisible(false)}
              aria-label="Menü schließen"
            >
              <FontAwesomeIcon icon={faXmark} />
            </button>
          </>
        }
        menuIntroduction={
          <p>
            Mit dieser Anwendung werden leerstehende Ladenlokale erfasst. Ein
            Tippen auf ein ALKIS-Gebäude zeigt Adresse, Gebäudefunktion und
            Geschosszahl an. Über das Plus-Symbol in der Infobox werden Fotos
            und die Angaben zum Leerstand erfasst. Bereits erfasste Leerstände
            erscheinen als rote Punkte, ein Tippen darauf öffnet das
            Datenblatt.
          </p>
        }
        menuFooter={
          <WideFooter
            version={getApplicationVersion(versionData)}
            className="ls-wf-menu"
          />
        }
        menuSections={[
          <Section
            key="filter"
            sectionKey="filter"
            sectionTitle={filterHeader(
              filtered?.features.length ?? 0,
              shownCount
            )}
            sectionBsStyle="primary"
            sectionContent={
              <FilterUI
                filter={filter}
                onFilterChange={onFilterChange}
                filtered={filtered}
                lookups={lookups}
              />
            }
          />,
          <FeatureCollectionContext.Provider
            key="settings"
            value={settingsFeatureCollectionContext}
          >
            <DefaultSettingsPanel
              checkBoxTextClustering="Ladenlokale maßstabsabhängig zusammenfassen"
              getSymbolSVG={previewSVG}
              overridingMapPreview={<PreviewMap />}
              sparseSettingsSectionsExtensions={[
                <Form key="display-options">
                  <label
                    style={{
                      display: "inline-block",
                      maxWidth: "100%",
                      marginBottom: "5px",
                      fontWeight: 700,
                    }}
                  >
                    Hilfsebenen
                  </label>
                  <br />
                  <Form.Check
                    type="checkbox"
                    id="checkbox_baudenkmale"
                    checked={showBaudenkmale}
                    onChange={() => onShowBaudenkmaleChange(!showBaudenkmale)}
                    label="Baudenkmäler einblenden"
                  />
                </Form>,
              ]}
            />
          </FeatureCollectionContext.Provider>,
        ]}
      />
    </CustomizationContextProvider>
  );
};
