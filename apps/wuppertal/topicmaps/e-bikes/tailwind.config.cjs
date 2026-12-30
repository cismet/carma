const { join } = require("path");
const { workspaceRoot } = require('@nx/devkit');
const { createGlobPatternsForDependencies } = require(join(
  workspaceRoot,
  "scripts/tailwind/dependency-globs.cjs"
));

const preset = require(join(workspaceRoot, 'tailwind.preset.cjs'));

const depsGlobs = createGlobPatternsForDependencies(__dirname);

const config = {
  presets: [preset],
  content: [
    join(__dirname, "src/**/*!(*.stories|*.spec|*.test).{js,ts,jsx,tsx}"),
    ...depsGlobs,
  ],
};

module.exports = config;
