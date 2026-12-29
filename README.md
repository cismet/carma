<div align="center">

<img alt="carma, cids architecture for reactive mapping applications. Map applications in the browser. Open source, MIT. By cismet." src="docs/assets/readme/carma-banner-light.svg#gh-light-mode-only" width="100%">
<img alt="carma, cids architecture for reactive mapping applications. Map applications in the browser. Open source, MIT. By cismet." src="docs/assets/readme/carma-banner-dark.svg#gh-dark-mode-only" width="100%">

<br>

[![License: MIT](https://img.shields.io/badge/license-MIT-fa8f10?style=flat-square)](LICENSE)
[![Nx](https://img.shields.io/badge/Nx-20-2f2f31?style=flat-square&logo=nx)](https://nx.dev)
[![React](https://img.shields.io/badge/React-18-2f2f31?style=flat-square&logo=react)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-2f2f31?style=flat-square&logo=typescript)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5-2f2f31?style=flat-square&logo=vite)](https://vite.dev)
[![MapLibre GL JS](https://img.shields.io/badge/MapLibre_GL_JS-5-2f2f31?style=flat-square&logo=maplibre)](https://maplibre.org)
[![three.js](https://img.shields.io/badge/three.js-0.186-2f2f31?style=flat-square&logo=threedotjs)](https://threejs.org)

**[Geoportal Wuppertal](https://digital-twin-wuppertal-live.github.io/geoportal/)** · **[Stadtplan](https://digital-twin-wuppertal-live.github.io/stadtplan/#/)** · **[All live apps](https://digital-twin-wuppertal-live.github.io/)** · **[cismet.de](https://cismet.de/en)** · **[Getting started](#getting-started)** · **[Contributing](CONTRIBUTING.md)**

</div>

carma (cids Architecture for Reactive Mapping Applications) is the platform [cismet](https://cismet.de/en) builds its map applications in the browser on. Every application on [cismet.de](https://cismet.de/en) runs on it, among them the DigiTal Zwilling Wuppertal, the digital twin built together with the City of Wuppertal. It is an instance of carmaTwin, cismet's software for digital twins.

This repository is a monorepo powered by Nx, designed to streamline the development of reactive GIS applications, with Vite as the bundler for fast builds and a good developer experience. It holds all of cismet's frameworks and also the customer projects built on them. carma is open source under the [MIT licence](LICENSE): nobody using it pays licence fees, and the code can be read at any time.

<table>
  <tr>
    <td width="50%"><a href="https://digital-twin-wuppertal-live.github.io/geoportal/"><img src="docs/assets/readme/geoportal-2d.webp" alt="Geoportal of the DigiTal Zwilling Wuppertal in 2D, the cadastral map with parcels, buildings and listed monuments around the town hall in Barmen, with an info box for the town hall"></a></td>
    <td width="50%"><a href="https://digital-twin-wuppertal-live.github.io/geoportal/"><img src="docs/assets/readme/geoportal-3d.webp" alt="Geoportal of the DigiTal Zwilling Wuppertal in 3D, the photorealistic city mesh of Barmen with 3D trees and shadows for 3 December, 13:40"></a></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub><b><a href="https://digital-twin-wuppertal-live.github.io/geoportal/">DigiTal Zwilling Wuppertal</a></b>, an instance of carmaTwin: the Geoportal in 2D and in 3D with trees and shadows</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%"><a href="https://digital-twin-wuppertal-live.github.io/stadtplan/#/"><img src="docs/assets/readme/stadtplan.webp" alt="Stadtplan Wuppertal, a city map with points of interest and an info box for the CityKirche Elberfeld"></a></td>
    <td width="50%"><a href="https://digital-twin-wuppertal-live.github.io/rainhazardmap/"><img src="docs/assets/readme/starkregen-gefahrenkarte-animated.webp" alt="Heavy-rain hazard map Wuppertal, animated: maximum water depths of a simulated heavy rain (SRI 10) over the aerial image, with water flowing along the streets"></a></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Stadtplan</b>, the city map of Wuppertal</sub></td>
    <td align="center"><sub><b>Starkregengefahrenkarte</b>, heavy-rain hazard map with flowing water</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://digital-twin-wuppertal-live.github.io/floodingmap/"><img src="docs/assets/readme/hochwasser-gefahrenkarte-animated.webp" alt="Flood hazard map Wuppertal in 3D, animated: the camera dives from above into a flooded street in the city mesh, a water gauge shows about 50 cm, then the camera zooms out again"></a></td>
    <td width="50%"><a href="https://digital-twin-wuppertal-live.github.io/kulturstadtplan/"><img src="docs/assets/readme/kulturstadtplan.webp" alt="Kulturstadtplan Wuppertal, cultural venues clustered on the city map with an info box for the opera house"></a></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Hochwassergefahrenkarte</b>, flood hazard map in 3D with a water gauge</sub></td>
    <td align="center"><sub><b>Kulturstadtplan</b>, the cultural city map</sub></td>
  </tr>
</table>

## Contents

- [What carma includes](#what-carma-includes)
- [Applications built on carma](#applications-built-on-carma)
- [Repository layout](#repository-layout)
- [cage](#cage)
- [Getting Started](#getting-started)
- [Deployment and Operation](#deployment-and-operation)
- [Development Guidelines](#development-guidelines)
- [Updating the Monorepo](#updating-the-monorepo)
- [Contributing](#contributing)
- [License](#license)
- [About cismet](#about-cismet)

## What carma includes

- 2D and 3D maps with MapLibre GL JS and three.js
- search that tolerates typos
- measuring, annotations, routing and printing
- sun position and shadows in the 3D city model
- remote control of a map display from a second device
- offline work with later sync for field apps
- login and permissions
- links that restore exactly the current map view
- customer-specific extensions as separate modules, open source as well

### Under the hood

- **Nx Monorepo:** Utilizes Nx to facilitate better code sharing and tooling across multiple applications and libraries within the same repository.
- **Vite Bundler:** Employs Vite for fast and lean builds, enhancing development with rapid updates and optimized production builds.
- **GIS-Focused:** Tailored for developing GIS applications, integrating mapping technologies seamlessly with modern web technologies.
- **React Framework:** Built with React to create interactive UIs efficiently, making the application reactive and user-friendly.

The map is MapLibre GL JS, with three.js for the 3D view. Leaflet is still in the tree for older code paths. Retired projects are kept in `afterlife/`; they are not built.

## Applications built on carma

The **DigiTal Zwilling Wuppertal** has three levels: the Geoportal, eight thematic twins (Fachzwillinge) and task twins (Teilzwillinge).

| Application | What it shows |
| --- | --- |
| [Geoportal](https://digital-twin-wuppertal-live.github.io/geoportal/) | the entry point to the digital twin, with all map layers |
| [Stadtplan](https://digital-twin-wuppertal-live.github.io/stadtplan/#/) | the city map with points of interest |
| [Starkregengefahrenkarte](https://digital-twin-wuppertal-live.github.io/rainhazardmap/) | heavy-rain hazard map, simulated water depths and flow |
| [Hochwassergefahrenkarte](https://digital-twin-wuppertal-live.github.io/floodingmap/) | flood hazard map, in 2D and 3D |
| [Kulturstadtplan](https://digital-twin-wuppertal-live.github.io/kulturstadtplan/) | cultural venues of the city |

Further topic maps in [`apps/wuppertal/topicmaps`](apps/wuppertal/topicmaps) include [Bäderkarte](https://digital-twin-wuppertal-live.github.io/baederkarte/), [B-Plan-Auskunft](https://digital-twin-wuppertal-live.github.io/bplan-auskunft/), [E-Bikes](https://digital-twin-wuppertal-live.github.io/ebikes/), [Elektromobilität](https://digital-twin-wuppertal-live.github.io/elektromobilitaet/), [FNP-Inspektor](https://digital-twin-wuppertal-live.github.io/fnp-inspektor/), [Hitze in der Stadt](https://digital-twin-wuppertal-live.github.io/hitzeinderstadt/), [Kita-Finder](https://digital-twin-wuppertal-live.github.io/kita-finder/), [Klimaorte](https://digital-twin-wuppertal-live.github.io/klimaorte/), [Luftmessstationen](https://digital-twin-wuppertal-live.github.io/luftmessstationen/), [Vorhabenkarte](https://digital-twin-wuppertal-live.github.io/vorhabenkarte/) and [X-and-Ride](https://digital-twin-wuppertal-live.github.io/xandride/). [Potenzialflächen-Online](https://digital-twin-wuppertal-live.github.io/potenzialflaechen-online/) and [Umweltalarm](https://digital-twin-wuppertal-live.github.io/umweltalarm/) need a login, as do the task twins Baumbewirtschaftung and Leerstandsmanagement.

The overview of every live deployment is at **[digital-twin-wuppertal-live.github.io](https://digital-twin-wuppertal-live.github.io/)**.

The specialist systems for Wuppertal have their web clients here as well: [BelIS](https://digital-twin-wuppertal-live.github.io/belis-desktop/) (street lighting), [LagIS](https://digital-twin-wuppertal-live.github.io/lagis-desktop/) (real estate), [VerDIS](https://digital-twin-wuppertal-live.github.io/verdis-desktop/) (sealed surfaces) and WuNDa (city data hub). They need a login.

## Repository layout

| Folder | Contents |
| --- | --- |
| [`apps/<city>/`](apps) | the applications of a city, e.g. [`wuppertal`](apps/wuppertal) (geoportal, topicmaps, belis, lagis, verdis, wunda, legals) or [`emsdetten`](apps/emsdetten) (rain hazard map) |
| [`apps/shared/`](apps/shared) | applications without a city: [`carma-twin`](apps/shared/carma-twin) (the application behind the geoportal, configured per city), pm-remote, cage-showcase |
| [`libraries/`](libraries) | shared libraries: mapping, commons, geo, units, types, providers, appframeworks, carma-api |
| [`playgrounds/`](playgrounds) | small apps for trying out a library or feature in isolation |
| [`services/`](services) | server-side helpers, e.g. the rasterfari tile server companion and map-relay |
| [`e2e/`](e2e) | Playwright end-to-end tests |
| [`scripts/`](scripts) | build, lint and data scripts, including the custom ESLint plugin |
| [`cage/`](cage) | the private cage submodule, see [cage](#cage) |

## cage

cage (carma Add-ons, Gated Edition) holds extensions to carma that are not open source yet. cismet's customers can use them in their applications free of charge. carma runs without them: where a module is missing, a simpler solution takes over or the feature is left out.

A module stays in the cage until it is "set free", that is, until the days its development took have been settled. Several customers can share that cost. Once a module is set free, it moves into carma and is published under the MIT licence.

cage currently contains carmaPM (projection mapping), pm-tools, carmaPlan, FlowFieldParticles and WmsBlend. How the submodule behaves in a checkout is described under [The cage submodule](#the-cage-submodule).

## Getting Started

### Prerequisites

- Node.js (LTS, 20 or later)
- npm

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/cismet/carma.git
   cd carma
   ```

2. Install the dependencies:

   ```bash
   npm install
   ```

3. On the `dev` branch (the default branch) you can also run the custom script

   ```bash
   npm run update
   ```

   to refresh the repo and update the public submodules.

4. Start an application in development mode, for example the geoportal:

   ```bash
   npx nx run geoportal:serve
   ```

## Deployment and Operation

Every application in this repository builds to plain static files. There is no server-side rendering and no application server. Any web server that can serve a directory will do, including nginx, Apache or a static hosting service. The GitHub Actions workflows in `.github/workflows/` and `deployment-config.json` are how cismet deploys to GitHub Pages; they are convenience, not a requirement, and nothing in the build depends on them.

### Deployment dashboards

Every deployment cismet runs from this repository is a GitHub Pages site in one of four GitHub organizations. Each organization has a dashboard page listing its deployments:

| Stage | Dashboard | Organization |
| --- | --- | --- |
| Live, the applications in production | [digital-twin-wuppertal-live.github.io](https://digital-twin-wuppertal-live.github.io/) | [digital-twin-wuppertal-live](https://github.com/digital-twin-wuppertal-live) |
| Dev, built continuously from `dev` | [carma-dev-deployments.github.io](https://carma-dev-deployments.github.io/) | [carma-dev-deployments](https://github.com/carma-dev-deployments) |
| Playgrounds, built from `dev` | [carma-dev-playground-deployments.github.io](https://carma-dev-playground-deployments.github.io/) | [carma-dev-playground-deployments](https://github.com/carma-dev-playground-deployments) |
| Pull request previews, one per PR and app | [carma-pr-deployments.github.io](https://carma-pr-deployments.github.io/) | [carma-pr-deployments](https://github.com/carma-pr-deployments) |

### Building an application

Build one application at a time. The project name is the key in the app's `project.json`:

```bash
npx nx run geoportal:build --configuration=production
```

The result lands in `dist/` under the path of the app, for example `dist/apps/wuppertal/geoportal`. Copy that directory to your web server and you are done.

If the application is served from a subdirectory rather than the root of a domain, pass the path through to Vite:

```bash
npx nx run geoportal:build --configuration=production --base=/geoportal/
```

### Serving the files

Almost all applications use hash-based routing, so the web server never sees the in-app route and needs no rewrite rules. A minimal nginx server block is enough:

```nginx
server {
    listen 80;
    server_name maps.example.de;
    root /var/www/geoportal;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

The `try_files` fallback matters only for `belis/online`, which is the one application using browser-based routing. For the others it is harmless.

Serve over HTTPS. Several applications request the browser geolocation API, which modern browsers only grant on a secure origin.

### Backend services

An instance needs more than the static files. The applications are clients for services that are operated separately:

- a cids/WuNDa server for the object and query interface (DAQ) used by the domain applications
- gazetteer data for the search
- WMS and WFS services for the map layers, usually operated by the municipality
- a tile server for vector and raster tiles, and rasterfari for the raster maps, see `services/`
- authentication against the cids server for the non-public applications

Which of these a given application needs depends on the application. The public topic maps get by with map services and gazetteer data; belis, lagis, verdis and wunda additionally need the cids backend and a login. The endpoints are configured per application in its source; there is no single runtime configuration file that can be edited after the build.

Without those services an instance builds and loads, but stays empty. Running carma outside of Wuppertal therefore means either connecting it to comparable services of your own or replacing the layer and data configuration of the applications you want to use.

## Development Guidelines

### Dev Environment

Node.js 20 or later.

### Commit Guidelines

Before committing, ensure that the following conditions are met:

If only one project is affected, run nx build before pushing:

`npx nx build my-project-name`

For the whole monorepo, run

`npx nx run-many -t build --nxBail`

to check that all projects build before committing.

Some possible additional checks:

`npx nx run-many -t lint  --nxBail`

`npx nx run-many -t build-storybook --nxBail`

`npx nx run-many -t test --nxBail`

### Submodules

If build errors occur due to submodules run:

`npm run update`

again, or just

`git submodule update --init --recursive --remote --checkout --force -- libraries/collaboration`

to force update to current remote state of the public submodules in the repository.

#### The cage submodule

`cage/cage-submodule` points at the private repository `cismet/cage`, so `npm run update` leaves it alone and the directory stays empty for everyone without access. carma builds fine that way: caged addons resolve to nothing and the components that would render them render nothing.

With access to `cismet/cage`, use

`npm run update-with-cage`

which updates every submodule including cage. `update-force` and `update-force-with-cage` are the same split for the variant that also runs `nx reset` and `npm ci`.

### TypeScript configuration

carma uses TypeScript 5.7 (5.5 as of July 2024). The projects are not transpiled by TypeScript itself, which does not emit js.

[`tsconfig`](https://www.typescriptlang.org/tsconfig/) settings exist primarily for DX.

vite build and [`vite-plugin-dts`](https://www.npmjs.com/package/vite-plugin-dts) are taking care of the actual transpiling and typescript declaration.

#### Connector `tsconfig.json` rule (all libs/apps)

- use exactly one base extend in connector `tsconfig.json`:
  - [`/tsconfig.base.json`](/tsconfig.base.json) as default.
  - [`/tsconfig.legacy.base.json`](/tsconfig.legacy.base.json) only when dependency compatibility issues require fallback.
- no custom project-level [`compilerOptions`](https://www.typescriptlang.org/tsconfig/#compilerOptions) in connector `tsconfig.json`.

#### handling code imports

Manually imported/copied `.js` and `.jsx` files that don't have any meaningful type safety checks (ts-ified by lots of _any_) should stay as `.js` and `.jsx` and not be renamed to `.ts` and `.tsx` or flagged with `ts-ignore` before proper type safety is implemented.
All configurations should allow importing `.js`

#### Types

Common custom carma types and type declarations for external libraries are defined in type-only packages. These packages use zero-build configuration: TypeScript consumes declaration files directly from source via path aliases, eliminating build steps for pure type definitions.

**Type-only packages:**
- `@carma-types` - Global types index ([`libraries/types/`](libraries/types/))
- `@carma-geo/types` - Geographic types ([`libraries/geo/types/`](libraries/geo/types/))
- `@carma/units/types` - Branded unit types with [Radians-first convention](libraries/commons/units/types/BRANDED-UNITS.md) ([`libraries/commons/units/types/`](libraries/commons/units/types/))

**Configuration:** Type-only packages have no build target. Their `package.json` points exports directly to source (e.g., `"types": "./src/index.d.ts"`), and path aliases in `tsconfig.base.json` resolve directly to `.d.ts` files. This approach requires no compilation since TypeScript natively reads declaration files.

#### verbatim Module Syntax

types are enforced to be imported separately from the module.
e.g.:

```
import type { ReactNode } from "react";
import { useEffect } from "react";
```

not mixed in like

```
import React, { useEffect, ReactNode } from "react";
```

#### import order

Use this canonical import order in repo code:

1. `react`, `react-redux`, and Node built-ins
2. true third-party packages such as `antd`, `d3`, `leaflet`, `maplibre-gl`, `three`, Storybook, Vitest, and similar vendor modules
3. repo first-party packages that are not `@carma-*`, especially `react-cismap`, `react-cismap/*`, `@cismet-dev/*`, and `@cismet/*`
4. monorepo packages under `@carma-*`
5. local relative imports
   - order local relative imports from far to near (for example `../../foo` before `../foo` before `./foo`)
   - do not jump across monorepo library boundaries with relative paths; use the package alias/import surface instead
6. side-effect imports last, especially CSS, widget styles, and other asset-only imports such as `import "maplibre-gl/dist/maplibre-gl.css";`

Keep import blocks stable and alphabetized within each block.

#### Cross-engine feature topology

For platform features that should remain mapping-engine-agnostic, prefer one shared feature package plus one explicit engine bridge package per mapping engine.

Example target shape:

```text
libraries/mapping/annotations/
  src/lib/core/*              # contracts, domain logic, DTOs, pure transforms
  src/lib/runtime/*           # engine-agnostic orchestration only, if needed

libraries/mapping/annotations/maplibre/
  src/lib/runtime/*           # MapLibre GL JS bindings

libraries/mapping/annotations/leaflet/
  src/lib/runtime/*           # Leaflet or react-cismap bindings
```

Dependency direction:

- `annotations` must not depend on MapLibre GL JS, Leaflet, or `react-cismap`
- `annotations/maplibre` may depend on `annotations` and MapLibre-specific helper packages
- `annotations/leaflet` may depend on `annotations` and Leaflet-specific helper packages
- bridge packages should not depend on each other

Why this shape is preferred:

- shared feature logic stays vendor-light, testable, and easier to reuse
- mapping-engine retirement or replacement is localized to one bridge package instead of leaking through the feature core
- apps can opt into the engine bridges they need without scattering engine checks through shared providers or domain logic

A concrete example of this pattern is documented in [`libraries/mapping/engines-interop/navigation-controls/README.md`](./libraries/mapping/engines-interop/navigation-controls/README.md).

### Linting

uses eslint flat config in

[`/eslint.config.cjs`](/eslint.config.cjs)

can be run per project with

`npx nx run [projectname]:lint `

Default ruleset is `tseslint.configs.strictTypeChecked.`
with some custom react and a11y rules.

desirable should be 0 warnings for added code.

for nx to register changes to the file, one might need to clear the cache with

`npx nx reset`

or run with skip cache option

`npx nx run [projectname]:lint --skipNxCache`

## Updating the Monorepo

### Updating the Nx CLI

Always do nx updates with the provided migrate utility.

-- `npx nx migrate nx@latest`

(prerequisites: have `npm-check-updates` installed globally with `npm install -g npm-check-updates`)

until further notice keep:

- eslint at 8.57
- prettier at 2.8.8
- react at 18
- vite at 6.x, never below 6.4.6 (earlier versions have the dev server RCE GHSA-p4f5-76q4-ffq7 / CVE-2026-140097; vite 7 needs nx 22, @nx/vite 20.8 accepts vite 5 and 6 only)
- vitest at 3.x (@nx/vite 20.8 accepts vitest up to 3)
- ua-parser-js at 1.0.40 (v2 has AGPL license)

the remaining dev deps can be listed

`npx npm-check-updates --dep dev --reject "eslint* vite* @vitest* prettier *storybook* react* @types"`

update the individual packages as needed or use interactive mode for batch updates.

`npx npm-check-updates --dep dev -i `

### Updating prod packages

should happen on a per package basis only as needed and has no update policy yet.
be sure to check and update the complementing @types packages in dev deps as well.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request, and note the [code of conduct](CODE_OF_CONDUCT.md). Security issues go through the process in [SECURITY.md](SECURITY.md), not through public issues.

## License

carma is released under the [MIT License](LICENSE), copyright cismet GmbH. A German translation for reference (not legally binding) is in [LICENSE.de.md](LICENSE.de.md).

## About cismet

<a href="https://cismet.de/en#gh-light-mode-only"><img alt="cismet.de: Wuppertal and the Schwebebahn in 3D, rendered in the browser with carma technology" src="docs/assets/readme/cismet-website-light-animated.webp#gh-light-mode-only" width="100%"></a>
<a href="https://cismet.de/en#gh-dark-mode-only"><img alt="cismet.de: Wuppertal and the Schwebebahn in 3D, rendered in the browser with carma technology" src="docs/assets/readme/cismet-website-dark-animated.webp#gh-dark-mode-only" width="100%"></a>

[cismet GmbH](https://cismet.de/en) makes maps, data, consulting and user-friendly software for municipalities, environmental agencies and companies, since 2002. The company started as a spin-off of the Environmental Informatics Group at the Hochschule für Technik und Wirtschaft des Saarlandes and has its registered office in Tholey, Saarland. The City of Wuppertal has been a customer since 2002.

Before carma, cismet's first major tool was cids, a Java platform that brings geodata and administrative data together. The specialist systems in Wuppertal and the water information systems of Mecklenburg-Vorpommern still run on it.

[cismet.de](https://cismet.de/en) · [GitHub](https://github.com/cismet) · [LinkedIn](https://www.linkedin.com/company/cismet-gmbh) · opensource@cismet.de
