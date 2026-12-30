// Tailwind content patterns for the libraries an app depends on, for the
// `content` list of a tailwind.config.cjs.
//
// Nx adds one "nothing in node_modules" pattern per library. Tailwind 3 pairs
// every folder with every one of them each time it runs, so with 55 libraries
// a dev server held back each saved change for 2 to 3 seconds. A single pattern
// for the whole workspace leaves out the same files and takes about 0.1 s.

const { join } = require("path");
const { normalizePath, workspaceRoot } = require("@nx/devkit");
const nx = require("@nx/react/tailwind");

const NO_NODE_MODULES = `!${normalizePath(
  join(workspaceRoot, "**/node_modules/**")
)}`;

/** @param {string} projectDir folder of the app, `__dirname` of its config */
const createGlobPatternsForDependencies = (projectDir) => [
  ...nx
    .createGlobPatternsForDependencies(projectDir)
    .filter((pattern) => !pattern.startsWith("!")),
  NO_NODE_MODULES,
];

module.exports = { createGlobPatternsForDependencies };
