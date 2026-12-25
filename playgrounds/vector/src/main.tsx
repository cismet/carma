import { StrictMode, useEffect, useRef, useState } from "react";
import * as ReactDOM from "react-dom/client";
import {
  HashRouter as Router,
  Routes,
  Route,
  useSearchParams,
} from "react-router-dom";
import {
  GazDataProvider,
  SelectionProvider,
} from "@carma-appframeworks/portals";
import { defaultGazDataConfig } from "@carma-commons/resources";
import { SandboxedEvalProvider } from "@carma-commons/sandbox-eval";
import { cjsGlobalShim } from "@carma-commons/utils";
import { LibreContextProvider } from "@carma-mapping/engines/maplibre";
import { CarmaLightBox } from "@carma-mapping/lightbox";
import TopicMapContextProvider from "react-cismap/contexts/TopicMapContextProvider";
import StyleViewer from "./app/StyleViewer";
import LibreMap2 from "./app/LibreMap2";
import ExperimentalLibreMap from "./app/ExperimentalLibreMap";
import poisStyle from "./poiStyle.json";
import type { NamedStyle, VectorStyle } from "./app/types";
import SimpleMapLibreMap from "./app/SimpleMapLibre";

const originalWarn = console.warn.bind(console);
const originalError = console.error.bind(console);
console.warn = (message, ...args) => {
  if (
    message?.includes &&
    !message.includes("ReactDOM.render is no longer supported in React 18")
  ) {
    originalWarn(message, ...args);
  }
};
console.error = (message, ...args) => {
  if (
    message?.includes &&
    !message.includes("ReactDOM.render is no longer supported in React 18")
  ) {
    originalError(message, ...args);
  }
};

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);

cjsGlobalShim();

const backgroundConfigurations = {
  stadtplan: {
    layerkey: "wupp-plan-live@90",
    title: "Stadtplan",
  },
};

const poiStyles: NamedStyle[] = [{ name: "poi", style: poisStyle }];

// several style URLs come comma separated
const stylesFromParam = (vectorStyles: string | null): NamedStyle[] =>
  [...new Set(vectorStyles?.split(",").filter(Boolean))].map((url) => ({
    name: url,
    style: url,
  }));

const RootComponent = () => {
  const [searchParams] = useSearchParams();
  const vectorStyles = searchParams.get("vectorStyles");
  const [styles, setStyles] = useState<NamedStyle[]>(() =>
    stylesFromParam(vectorStyles)
  );
  const dropCount = useRef(0);

  // Depends on the parameter itself: the map writes its position into the same
  // address, which must neither rebuild the styles nor replace a dropped one.
  useEffect(() => {
    setStyles(stylesFromParam(vectorStyles));
  }, [vectorStyles]);

  useEffect(() => {
    // the count keeps two versions of the same file apart as map layers
    const showDroppedStyle = (style: VectorStyle) => {
      dropCount.current += 1;
      setStyles([{ name: `dropped-${dropCount.current}`, style }]);
    };

    const handleDrop = async (event: DragEvent) => {
      event.preventDefault();

      const url = event.dataTransfer?.getData("URL");
      console.log("handleDrop", url);

      if (url) {
        try {
          // Fetch the content of the URL
          const response = await fetch(url);

          if (response.ok) {
            const contentType = response.headers.get("Content-Type");

            if (contentType?.includes("application/json")) {
              const jsonData = await response.json();
              console.log("JSON content fetched:", jsonData);

              showDroppedStyle(jsonData);
            } else {
              console.warn("The content is not JSON");
            }
          } else {
            console.error("Failed to fetch the URL:", response.statusText);
          }
        } catch (error) {
          console.error("Error fetching URL:", error);
        }
      } else if (
        event.dataTransfer?.files &&
        event.dataTransfer.files.length > 0
      ) {
        // Handle file drop
        const file = event.dataTransfer.files[0]; // Get the first dropped file
        console.log("File dropped:", file.name, file);

        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            // Attempt to parse the file content as JSON
            const fileContent = e.target?.result;
            if (typeof fileContent === "string") {
              const processedContent = fileContent.replace(
                /__SERVER_URL__/g,
                "https://tiles.cismet.de"
              );

              const jsonData = JSON.parse(processedContent);
              console.log("Parsed JSON from file:", jsonData);

              showDroppedStyle(jsonData);
            }
          } catch (error) {
            console.error("Failed to parse the file as JSON:", error);
          }
        };

        reader.readAsText(file); // Read the file as text
      }
    };

    const handleDragOver = (event: DragEvent) => {
      event.preventDefault();
    };

    window.addEventListener("drop", handleDrop);
    window.addEventListener("dragover", handleDragOver);

    return () => {
      window.removeEventListener("drop", handleDrop);
      window.removeEventListener("dragover", handleDragOver);
    };
  }, []);

  return (
    <div className="App">
      <Routes>
        <Route path="/" element={<StyleViewer styles={styles} />}></Route>
        <Route path="/simple" element={<SimpleMapLibreMap />}></Route>
        {/* old links to the removed Leaflet page still show their style */}
        <Route
          path="/leaflet"
          element={<StyleViewer styles={styles} />}
        ></Route>
        <Route
          path="/maplibre"
          element={<StyleViewer styles={styles} />}
        ></Route>{" "}
        <Route path="/maplibre2" element={<LibreMap2 />}></Route>
        <Route
          path="/maplibreWithPois"
          element={<StyleViewer styles={poiStyles} />}
        ></Route>
        <Route
          path="/experimentalMaplibre"
          element={<ExperimentalLibreMap />}
        ></Route>
      </Routes>
    </div>
  );
};

root.render(
  <StrictMode>
    <SandboxedEvalProvider>
      <Router>
        <TopicMapContextProvider
          infoBoxPixelWidth={350}
          backgroundConfigurations={backgroundConfigurations}
        >
          <GazDataProvider config={defaultGazDataConfig}>
            <SelectionProvider>
              <LibreContextProvider>
                <CarmaLightBox>
                  <RootComponent />
                </CarmaLightBox>
              </LibreContextProvider>
            </SelectionProvider>
          </GazDataProvider>
        </TopicMapContextProvider>
      </Router>
    </SandboxedEvalProvider>
  </StrictMode>
);
