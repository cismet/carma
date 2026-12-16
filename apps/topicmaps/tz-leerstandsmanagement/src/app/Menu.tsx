import CustomizationContextProvider from "react-cismap/contexts/CustomizationContextProvider";
import DefaultSettingsPanel from "react-cismap/topicmaps/menu/DefaultSettingsPanel";
import ModalApplicationMenu from "react-cismap/topicmaps/menu/ModalApplicationMenu";
import { Form } from "react-bootstrap";
import { getApplicationVersion } from "@carma-commons/utils";
import { PreviewLibreMap } from "@carma-mapping/engines/maplibre";
import versionData from "../version.json";
import type { LeerstandStatus } from "./helper/status";
import { STATUS_ORDER, STATUS_STYLE } from "./helper/status";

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
}

export const Menu = ({
  showBaudenkmale,
  onShowBaudenkmaleChange,
}: MenuProps) => {
  return (
    <CustomizationContextProvider customizations={{}}>
      <ModalApplicationMenu
        menuIcon="bars"
        menuTitle="Einstellungen"
        menuIntroduction={
          <p>
            Mit dieser Anwendung werden leerstehende Ladenlokale erfasst. Ein
            Tipp auf ein ALKIS-Gebäude zeigt Adresse, Gebäudefunktion und
            Geschosszahl an; über das Plus-Symbol in der Infobox werden Fotos
            und die Angaben zum Leerstand erfasst. Bereits erfasste Leerstände
            erscheinen als Punkte; ein Tipp darauf zeigt sie in der Infobox, das
            Stift-Symbol öffnet sie zum Bearbeiten. Die Farbe zeigt, ob die
            Fläche noch leer steht oder eine Nachnutzung erfasst ist:
            <span style={{ display: "block", marginTop: 6 }}>
              {STATUS_ORDER.map((s) => (
                <span key={s} style={{ marginRight: 16, whiteSpace: "nowrap" }}>
                  {statusDot(s, 14)} {STATUS_STYLE[s].label}
                </span>
              ))}
            </span>
          </p>
        }
        menuFooter={
          <div style={{ fontSize: 12, color: "#777" }}>
            Teilzwilling Leerstandsmanagement, Version{" "}
            {getApplicationVersion(versionData)}
          </div>
        }
        menuSections={[
          <DefaultSettingsPanel
            key="settings"
            skipClusteringSettings={true}
            getSymbolSVG={previewSVG}
            overridingMapPreview={<PreviewLibreMap />}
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
          />,
        ]}
      />
    </CustomizationContextProvider>
  );
};
