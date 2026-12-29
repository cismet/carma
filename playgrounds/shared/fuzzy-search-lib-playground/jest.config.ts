/* eslint-disable */
module.exports = {
  displayName: "fuzzy-search-lib-playground",
  preset: "../../../jest.preset.js",
  transform: {
    "^(?!.*\\.(js|jsx|ts|tsx|css|json)$)": "@nx/react/plugins/jest",
  },
  moduleFileExtensions: ["ts", "tsx", "js", "jsx"],
  coverageDirectory: "../../../coverage/playgrounds/shared/fuzzy-search-lib-playground",
};
