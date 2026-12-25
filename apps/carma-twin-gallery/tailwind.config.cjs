const { join } = require("path");
const { workspaceRoot } = require("@nx/devkit");
const { createGlobPatternsForDependencies } = require("@nx/react/tailwind");

const SOURCES = "src/**/*!(*.stories|*.spec|*.test).{js,ts,jsx,tsx}";
const geoportal = join(workspaceRoot, "apps/geoportal");

module.exports = {
  presets: [require(join(workspaceRoot, "tailwind.preset.cjs"))],
  // every city is the geoportal with another configuration, so its classes count
  content: [
    join(__dirname, SOURCES),
    join(__dirname, "*.html"),
    join(geoportal, SOURCES),
    ...createGlobPatternsForDependencies(geoportal),
  ],
};
