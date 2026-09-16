# carma-api

Public, imperative `carma.*` surface callable from app code and from the browser
devtools console (`window.carma`; the geoportal and the stadtplan set it
everywhere but on live).

This library is a **stateless leaf**: it holds no state and has **zero
`@carma-*` runtime deps**. Apps register adapters per namespace at bootstrap;
the facades delegate every call into the registered adapter. Its one outside
runtime dependency is `zod`, for describing API functions (below).

## Described functions: `carma.call`, `carma.list`, `carma.help`

Every API function that tests, the console or an AI should reach is described
once: name, title, description, input and output as zod schemas, whether an AI
may call it (`ai`, default no), whether it only reads (`readOnly`), and when it
can run (`isAvailable`). Everything else is read from that description.

```ts
await carma.call("mapping2D.flyTo", { lat, lng, zoom: 16 }); // input checked first
await carma.call("mapping2D.getLayerIDs");                    // input {} may be left out
carma.list();          // [{ name, title, description, ai, readOnly, available, input, output }], schemas as JSON Schema
carma.help("layer");   // the same as text in the console, filtered by name
```

`carma.call` rejects with a `CarmaApiError` whose `code` says why: `unknown`
(no such function), `unavailable` (no map yet, or the addon that brings it is
off; the message names the addon and how to switch it on), `invalid-input` (the message lists the fields),
`not-for-ai` (the caller passed `{ caller: "ai" }` and the function is not
marked `ai`), `invalid-output` (an AI called and the result does not fit the
function's description; other callers get the result and a warning in the
console). The AI bridge passes `caller: "ai"`, so the AI rules hold in the page.

The functions the page has without any addon are in `src/lib/core-api.ts`
(`coreApiFunctions`). A feature that brings its own registers them while it is
mounted and removes them on unmount:

```ts
const remove = registerApiFunctions([
  defineApiFunction({
    name: "<group>.<function>",
    title: "...",
    description: "...",
    input: z.object({ ... }),
    output: z.boolean(),
    ai: true,
    run: (input) => ...,
  }),
]);
```

A description can also stand alone, without the code, as an
`ApiFunctionDescription` (`{ ... } as const satisfies ApiFunctionDescription`),
and `defineApiFunction({ ...description, run })` adds the code where it runs.
Two things are made from such descriptions:

- `declareApiFunctions([{ ...description, addon }])` makes a function known
  before anything carries it out. `carma.list()` shows it with
  `available: false` and the `addon` it needs, and a call is answered with
  `unavailable` naming that addon instead of `unknown`.
- `api.json` carries it (next paragraph), so a program knows it while the addon
  is off.

The functions of the geoportal's addons work this way; how an addon brings its
own is in `libraries/mapping/addons/README.md`.

`vite-plugin-api-json.ts` puts the same descriptions next to an app's
`index.html` as `api.json` (served in dev, written into the build), so a
program can read an app's API without opening it. `carmaApiJson(more)` takes
the descriptions the app has besides the core ones; Vite loads its config
without the `@carma-*` aliases, so the files they come from may import only
`zod`, types and relative files. The geoportal and the stadtplan use it with
`addonApiFunctions`.

### In e2e tests

`carmaPage` from `@carma-commons/e2e` waits until the page has its API and a map
that answers, then calls functions by name. Set up and check through the API,
click only what the test is about:

```ts
import { carmaPage } from "@carma-commons/e2e";
import type { CoreApiCalls } from "@carma-api";

const twin = await carmaPage<CoreApiCalls>(page);
await twin.call("mapping2D.flyTo", { lat: 51.2565, lng: 7.1495, zoom: 16 });
```

`CoreApiCalls` gives names, input and output their types,
`CoreApiCalls & AddonApiCalls` (from `@carma-mapping/addons`) those of the
addons as well. The page has to set
`window.carma`: the geoportal and the stadtplan do on dev servers and in builds
on localhost (`E2E_DIST_DIR`), the dev deployment and PR previews, not on live.

## Using it

```ts
import { carma } from "@carma-api";

carma.mapping.getMode();                     // "2d" | "3d" | null
carma.mapping.setHomeOverride({ lat, lng, zoom, tooltip, overlayLabel, overlayDestination }); // move the home button's target and its texts
carma.mapping.setHomeOverride(null);         // hand the home position back to the app

// 2D (leaflet)
carma.mapping2D.activate();
carma.mapping2D.getPosition();               // { lat, lng, zoom } | null
carma.mapping2D.flyTo(lat, lng, zoom?);       // starts the flight; carma.call("mapping2D.flyTo", …) answers on arrival
carma.mapping2D.whenStill();                 // Promise: the map stands still
carma.mapping2D.zoomIn();
carma.mapping2D.zoomOut();
carma.mapping2D.hasLayer(id);
carma.mapping2D.addLayer(id);                // Promise<boolean>
carma.mapping2D.removeLayer(id);             // boolean (false = not on the map, or a permanent row that stays)
carma.mapping2D.getLayerIDs();
carma.mapping2D.getLayerVisibility(id);      // boolean | null (null = not on the map)
carma.mapping2D.getBackgroundLayers();        // [{ id, title, group }] — possible base maps
carma.mapping2D.setBackgroundLayer(id);      // switch base map, e.g. "stadtplan"

// 3D (the MapLibre 3D view)
carma.mapping3D.activate();                  // like the 3D button; carma.mapping2D.activate() goes back
carma.mapping3D.isSupported();               // false on routes and devices without a 3D view
carma.mapping3D.isEnabled();
await carma.mapping3D.setEnabled(true);      // { enabled, ready }: answers when the view is loaded and tilted;
                                             // ready is false when that takes longer than 15 seconds
carma.mapping3D.toggleOrbit();               // turn around the middle of the view; nothing in 2D
carma.mapping3D.startOrbit();                // input on the map, any other camera move or leaving 3D stops it
carma.mapping3D.stopOrbit();
carma.mapping3D.isOrbiting();
carma.mapping3D.getCameraPosition();         // { lon, lat, height, heading, pitch, roll } of the eye | null in 2D
carma.mapping3D.flyTo(lon, lat, height?);    // eye to the point, north up, looking straight down
carma.mapping3D.zoomIn();                    // one zoom step; the four do nothing in 2D
carma.mapping3D.zoomOut();
// angles as Cesium gave them: heading clockwise from north, pitch -90 straight down, 0 at the horizon;
// heights in metres above sea level (Cesium's were above the ellipsoid, about 47 m more in Wuppertal)

carma.ui.openMenu();
carma.ui.openHelperOverlay();
const removeAction = carma.ui.addInfoBoxAction({
  key: "routing",
  tooltip: "Route anzeigen",
  icon: faRoute,                             // or iconname: "car"
  active: false,
  onClick: () => {},
});                                          // a button in the selected feature's info box
removeAction();
const removeNote = carma.ui.addInfoBoxNote({
  key: "routing",
  text: "12 Min · 4,3 km",
  icon: faCar,
});                                          // a line of text above the info box's links
removeNote();
const showControls = carma.ui.hideControls({
  key: "routing",
  keepLayerRows: ["__routing__"],            // layer bar rows that stay
});                                          // map only: navbar, buttons, search, info box go
showControls();

// gazetteer search
const removeMode = carma.gazetteer.addMode({
  key: "bplaene",
  label: "Bebauungspläne",
  sources: [{ topic: "bplaene.v2", url: "...", crs: "3857" }],
});                                          // extra mode in the search dropdown
carma.gazetteer.addSource({ topic, url, crs }); // extra source in the default search
removeMode();                                // contributions return their remover

// nuke persisted browser state (dev: "something is wrong, reset it")
await carma.nuke.list();                     // { localStorage, sessionStorage, localforage, catalogCache, indexedDB }
await carma.nuke.all();                      // wipe everything of this origin, then reload
await carma.nuke.all({ reload: false });     // same, but stay on the page
await carma.nuke.persistedState();           // redux-persist records (persist:*)
await carma.nuke.layers();                   // only redux mapping.layers (in memory + persisted), saved maps stay
await carma.nuke.catalogCache();             // WMS capabilities / catalog query cache
await carma.nuke.favorites();
await carma.nuke.measurements();
await carma.nuke.addonOverrides();
await carma.nuke.auth();                     // jwt, user, user groups
await carma.nuke.localStorage();
// targeted commands take { reload: true } too; each resolves with the removed keys

// measurements
carma.annotations.isAvailable();             // a measurement runtime is active
carma.annotations.getState();                // { activeTool, tools, selectedIds, draft, annotations } | null
await carma.annotations.createMeasurement(   // tool, one click per coordinate, finish: the new id
  "distance",
  [{ longitude, latitude, altitude }, { longitude, latitude, altitude }],
  { stepDelayMs: 700 }                        // slow enough to watch; select: true by default
);
carma.annotations.addMeasurements(geoJson, { select: true }); // the measurement export -> ids
carma.annotations.exportMeasurements();      // all measurements as the export
await carma.annotations.activateTool("area"); // step by step instead:
await carma.annotations.pickAt({ longitude, latitude, altitude });
await carma.annotations.finish();            // like a double click: the new id
carma.annotations.cancel();                  // drop the draft
carma.annotations.select(ids); carma.annotations.remove(ids); carma.annotations.flyTo(ids?);
const stop = carma.annotations.subscribe(() => {}); // store updates; returns its remover

// camera, ECEF
const pose = carma.camera.getPose();         // { position, direction, up, fovY } | null
carma.camera.setPose(pose);                  // jump
await carma.camera.flyToPose(pose, { durationMs: 2000 }); // morph position, orientation, roll and fov
await carma.camera.lookAt(eye, target, { durationMs: 2000, fovY }); // upright look-at, ECEF [x, y, z]
carma.camera.stop();                         // stop a flight where it is
```

The apps attach the same object to `window.carma`, so you can poke at it
from the browser console: on dev servers and in builds on localhost, the dev
deployment and PR previews (`exposesCarmaGlobal` in `@carma-commons/utils`).

## Who registers the map: `registerMapping`, `registerMapLayers`

`mapping`, `mapping2D` and `mapping3D` are fed from two sides:

- `registerMapping(MapAdapter)`: the map itself, its position, flights and
  camera. The always-on addon `map` (`addons/MapBasics` in
  `@carma-mapping/addons`) does this on every page with an `AddonHost`.
- `registerMapLayers(MapLayersAdapter)`: the page's layers and base maps, from
  whoever keeps them. In the geoportal that is `useMapLayersAdapter` over the
  Redux store, in an app with `CarmaMapWithAddons` the `libreLayers` prop.

Every member of `MapLayersAdapter` is optional. What an app leaves out is listed
with `available: false` and answered with `unavailable`: the stadtplan has fixed
layers, so it can hide `POIs` but has no `mapping2D.addLayer`.

## Namespaces

Currently shipped: `annotations`, `camera`, `config`, `mapping`, `ui`,
`gazetteer`, `nuke`.

`annotations` and `camera` are registered by the active measurement runtime
(`AnnotationsProvider`), not by `CarmaApiBridge`; the latest active runtime
answers. Clicks are geographic coordinates (`pickAt`). Camera poses are ECEF
(EPSG:4978): `position` in meters, unit `direction` and screen-`up` (roll),
`fovY` in radians; near/far and principal point stay the engine's.

Planned (not yet implemented): `auth`, `print`, ...

## How to add a namespace

A namespace belongs in `carma-api` only if it is a **public imperative
surface** (console-usable, app-callable). Internal module helpers do **not**
belong here.

**Library side** (`libraries/carma-api/src/`):

1. Create `lib/<namespace>.ts` containing:
   - The `Adapter` and `Facade` interfaces (plus any value types).
   - A single `createNamespace<Adapter, Facade>((get) => ({ ... }))` call that
     exports the facade and the `register<Namespace>` function.
2. In `src/index.ts`:
   - Import the facade and merge it into the `carma` object.
   - Re-export `register<Namespace>` and the public types.

Example (`lib/foo.ts`):

```ts
import { createNamespace } from "./create-namespace";

export interface FooAdapter {
  doThing?: (id: string) => boolean;
}

export interface FooFacade {
  doThing: (id: string) => boolean;
}

export const { facade: foo, register: registerFoo } = createNamespace<
  FooAdapter,
  FooFacade
>((get) => ({
  doThing: (id) => get()?.doThing?.(id) ?? false,
}));
```

**App side**, for what only the geoportal's store and contexts know
(`libraries/appframeworks/portals/src/lib/components/carma-api-bridge/`; what
any map can do belongs into an addon, so other apps get it too):

1. Create `use<Namespace>Adapter.ts` next to the others. It grabs the hooks
   that namespace needs, builds the adapter, and registers it in one
   `useLayoutEffect` that calls `register<Namespace>` (returning
   `register<Namespace>(null)` for cleanup). This mirrors the library's
   one-file-per-namespace layout, so it stays obvious where each function
   comes from.
2. Call the new hook from `CarmaApiBridge.tsx`.

`CarmaApiBridge` stays a **single component** for every namespace (it just
delegates to the per-namespace hooks). Do **not** create a second bridge
component.

## Adding a function to an existing namespace

Three edits:

1. Add it to the `Adapter` interface (optional `?: (...) => ...` if apps may
   not implement it) and the `Facade` interface (required, with a sensible
   default when unset).
2. Wire the facade impl in the `createNamespace` call:
   `newFn: (id) => get()?.newFn?.(id) ?? defaultValue`.
3. Implement the closure in that namespace's `use<Namespace>Adapter.ts`
   (in `appframeworks/portals/src/lib/components/carma-api-bridge/`).

## Design rules

- **Null over throw.** Getters return `null` / `false` / `[]` when the adapter
  is unset or the app doesn't implement the method. Callers don't have to
  `try/catch`.
- **Primitives in, primitives out.** The adapter exposes and the facade
  returns plain data. This library never imports leaflet, cesium, redux, or
  any `@carma-*` package at runtime.
- **Stable facade identity.** The `carma.*.someMethod` reference never
  changes; only the adapter ref inside the namespace mutates. Safe to hold
  references, safe to attach to `window`.

## Lint

```sh
nx lint carma-api
```
