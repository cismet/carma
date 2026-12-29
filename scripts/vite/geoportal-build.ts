// Build settings of everything that ships the geoportal: the app itself and
// the instances of carmaTwin that live in an app of their own.

import type { BuildEnvironmentOptions } from "vite";

/** vendor chunks by load priority, for a fast first load and good caching */
const vendorChunks: Record<string, string[]> = {
  "vendor-react-core": [
    "react",
    "react-dom",
    "react-redux",
    "@reduxjs/toolkit",
    "redux-persist",
    "localforage",
    "react-router-dom",
  ],
  "vendor-ui": ["antd", "@ant-design/icons"],
  "vendor-ui-icons": [
    "@fortawesome/react-fontawesome",
    "@fortawesome/fontawesome-svg-core",
    "@fortawesome/free-solid-svg-icons",
    "@fortawesome/free-regular-svg-icons",
  ],
  "vendor-leaflet": [
    "leaflet",
    "react-leaflet",
    "leaflet-draw",
    "leaflet-editable",
  ],
  "vendor-cismap": ["react-cismap"],
  "vendor-maplibre": ["maplibre-gl"],
};

export const geoportalRolldownOutput = {
  // Rolldown has no object form of manualChunks; each vendor chunk is a
  // codeSplitting group matching the listed packages in node_modules.
  codeSplitting: {
    groups: Object.entries(vendorChunks).map(([name, packages]) => ({
      name,
      test: new RegExp(
        `[\\\\/]node_modules[\\\\/](${packages
          .map((p) => p.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))
          .join("|")})[\\\\/]`
      ),
    })),
  },
  // Run module bodies in source import order. Without it Rolldown runs
  // leaflet-draw (a plain script that reads the global L) at the top of
  // vendor-leaflet, before the lazily wrapped CommonJS leaflet has set
  // window.L: "L is not defined" and the whole UI fails to mount.
  strictExecutionOrder: true,
  // Exclude vendor chunks from sourcemaps to save memory
  sourcemapExcludeSources: true,
  sourcemapIgnoreList: (relativeSourcePath: string) =>
    // Exclude node_modules from sourcemaps, except the ones we debug into
    relativeSourcePath.includes("node_modules") &&
    !relativeSourcePath.includes("node_modules/leaflet") &&
    !relativeSourcePath.includes("node_modules/react-cismap"),
} satisfies NonNullable<BuildEnvironmentOptions["rolldownOptions"]>["output"];
