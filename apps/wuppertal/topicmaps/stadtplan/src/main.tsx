import { StrictMode } from "react";
import * as ReactDOM from "react-dom/client";
import {
  SelectionProvider,
  GazDataProvider,
  osmBackgroundConfiguration,
  backgroundModesWithOsm,
} from "@carma-appframeworks/portals";
import { SandboxedEvalProvider } from "@carma-commons/sandbox-eval";
import { LibreContextProvider } from "@carma-mapping/engines/maplibre";
import { CarmaLightBox } from "@carma-mapping/lightbox";
import TopicMapContextProvider from "react-cismap/contexts/TopicMapContextProvider";
import { defaultGazDataConfig } from "@carma-commons/resources";
import { cjsGlobalShim, exposesCarmaGlobal } from "@carma-commons/utils";
import { carma } from "@carma-api";
import App from "./app/App";

cjsGlobalShim();

if (exposesCarmaGlobal(import.meta.env.DEV)) {
  window.carma = carma;
}

const backgroundConfigurations = {
  lbk: {
    layerkey:
      "stadtplan_ohne_schrift@100|trueOrtho2024@75|stadtplan_nur_symbole_und_text@100",
    src: "/images/rain-hazard-map-bg/ortho.png",
    title: "Luftbildkarte",
  },
  stadtplan: {
    layerkey: "stadtplan_vector@100",
    src: "/images/rain-hazard-map-bg/citymap.png",
    title: "Stadtplan",
  },
  ...osmBackgroundConfiguration,
};

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);

root.render(
  <StrictMode>
    <SandboxedEvalProvider>
      <TopicMapContextProvider
        infoBoxPixelWidth={350}
        backgroundConfigurations={backgroundConfigurations}
        backgroundModes={backgroundModesWithOsm}
      >
        <GazDataProvider config={defaultGazDataConfig}>
          <SelectionProvider>
            <LibreContextProvider>
              <CarmaLightBox>
                <App />
              </CarmaLightBox>
            </LibreContextProvider>
          </SelectionProvider>
        </GazDataProvider>
      </TopicMapContextProvider>
    </SandboxedEvalProvider>
  </StrictMode>
);
