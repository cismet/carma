const { join } = require('path');
const { workspaceRoot } = require('@nx/devkit');
const { createGlobPatternsForDependencies } = require(join(
  workspaceRoot,
  'scripts/tailwind/dependency-globs.cjs'
));

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    join(
      __dirname,
      '{src,pages,components,app}/**/*!(*.stories|*.spec).{ts,tsx,html,js,jsx}'
    ),
    ...createGlobPatternsForDependencies(__dirname),
  ],
  theme: {
    extend: {
      backgroundImage: {
        backgroundImage: "url('/images/anatol-rurac-XM776JMGLoY-unsplash.jpg')",
      },
      colors: {
        primary: '#1677FF',
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
      },
    },
  },
  corePlugins: {
    preflight: false,
  },
};
