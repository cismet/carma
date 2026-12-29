/* eslint-disable */
module.exports = {
  displayName: "alkis-renderer-playground",
  preset: "../../../jest.preset.js",
  transform: {
    "^(?!.*\\.(js|jsx|ts|tsx|css|json)$)": "@nx/react/plugins/jest",
  },
  moduleFileExtensions: ["ts", "tsx", "js", "jsx"],
  coverageDirectory: "../../../coverage/playgrounds/wuppertal/alkis-renderer-playground",
};
