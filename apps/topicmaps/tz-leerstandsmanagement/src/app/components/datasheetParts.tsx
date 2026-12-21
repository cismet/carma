import type { ReactNode } from "react";
import { Accordion } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import Panel from "react-cismap/commons/Panel";
import { present } from "../helper/leerstandHelper";

import logoDigitalZwilling from "../../assets/logo-digital-zwilling.png";

export const NONE = <span className="ls-ds-none">–</span>;

export const KV = ({
  label,
  children,
}: {
  label: string;
  children?: ReactNode;
}) => (
  <div className="ls-ds-kv">
    <span>{label}</span>
    <span>{present(children) ? children : NONE}</span>
  </div>
);

/** react-cismap Panel in its own Accordion, as the other cismet datasheets use it */
export const Section = ({
  header,
  bsStyle,
  children,
}: {
  header: string;
  bsStyle: "info" | "success" | "warning";
  children: ReactNode;
}) => (
  <Accordion className="ls-ds-section" defaultActiveKey="0">
    <Panel header={header} eventKey="0" bsStyle={bsStyle}>
      {children}
    </Panel>
  </Accordion>
);

export const Fact = ({
  icon,
  tone,
  label,
  value,
  sub,
}: {
  icon: IconDefinition;
  tone: "blue" | "yellow" | "navy" | "green";
  label: string;
  value?: ReactNode;
  sub?: ReactNode;
}) => (
  <div className={"ls-ds-fact ls-ds-" + tone}>
    <span className="ls-ds-badge">
      <FontAwesomeIcon icon={icon} fixedWidth />
    </span>
    <div className="ls-ds-fact-text">
      <div className="ls-ds-fact-k">{label}</div>
      <div className={"ls-ds-fact-v" + (present(value) ? "" : " ls-empty")}>
        {present(value) ? value : "–"}
      </div>
      {present(sub) && <div className="ls-ds-fact-sub">{sub}</div>}
    </div>
  </div>
);

const LEGALS = "https://digital-twin-wuppertal-live.github.io/legals/#/";

/** texts and links of the collab datasheet footer, spread over the full width */
export const WideFooter = ({
  version,
  className,
}: {
  version: string;
  className?: string;
}) => (
  <footer className={className ? `ls-wf ${className}` : "ls-wf"}>
    <a
      href="https://smart.wuppertal.de/projekte/digital-zwilling.php"
      target="_blank"
      rel="noopener noreferrer"
    >
      <img src={logoDigitalZwilling} alt="Logo DigiTal Zwilling" />
    </a>
    <div className="ls-wf-app">
      <div>
        <b>Teilzwilling Leerstandsmanagement Wuppertal</b>
        <span className="ls-wf-version">{version}</span>
      </div>
      <div>
        powered by{" "}
        <a href="https://cismet.de/" target="_cismet">
          cismet GmbH
        </a>{" "}
        auf Basis von{" "}
        <a href="http://leafletjs.com/" target="_cismet">
          Leaflet
        </a>{" "}
        und{" "}
        <a href="https://github.com/cismet/carma" target="_cismet">
          carma
        </a>
      </div>
    </div>
    <div className="ls-wf-legal">
      <div>
        <b>Herausgeber Stadt Wuppertal</b>
      </div>
      <div>
        <a
          href={`${LEGALS}Datenschutzerklaerung_DigiTal-Zwilling_TopicMaps`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Datenschutzerklärung
        </a>
        <span className="ls-wf-sep">·</span>
        <a
          href={`${LEGALS}Impressum_DigiTal-Zwilling_TopicMaps`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Impressum
        </a>
      </div>
    </div>
  </footer>
);
