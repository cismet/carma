# navigation-controls

Shared runtime-bound navigation controls for Leaflet and MapLibre GL JS.

## Role

This package is the intended shared home for:

- cross-engine navigation-control contracts
- runtime adapter composition across Leaflet and MapLibre GL JS
- the React-free DOM/mount layer that binds generic control actions to a provided engine-bound methods object

This package is not the home for generic control skinning or `ViewState` provider logic.

## Contract Direction

The target public seam is operation-shaped rather than button-shaped so that Storybook controls, future scripted facades, and engine-switching interop can all call the same commands.

Current direction:

- `setView(...)`
- `flyTo(..., { duration })`
- `orbit(..., { duration, target })`
- `zoomIn({ mode, duration })`
- `zoomOut({ mode, duration })`
- `getPosition()`
- engine or mode activation handled one layer up by interop switching

Animated navigation commands may additionally carry lightweight lifecycle
callbacks via `NavigationTransitionLifecycle` / `NavigationTransitionOptions`.
`NavigationZoomOptions` inherits these hooks, and the same lifecycle is intended
for other finite animated actions such as `flyTo`, home transitions, or
compass-triggered alignment transitions:

- `onStarted`
- `onCompleted`
- `onCanceled`

These hooks are intended for transition-adjacent concerns such as temporary
render-scale adaptation or status instrumentation, not for owning camera state.

The final `carma.mapping.*` scripting surface can sit on top of this command layer without deep rewrites in the control implementation.

## Engine Implementation Reference

All methods are part of `NavigationMethods<TView>`. The home pose is fixed at construction time (not passed per call). Duration `0` means instant; duration absent uses the engine default (900 ms for `goHome`, 250–500 ms for zoom).

### `goHome(options?: NavigationTransitionOptions)`

| | Leaflet | MapLibre GL JS |
|---|---|---|
| animated | `map.flyTo(center, zoom, { duration: s })` | `map.easeTo({ ...camera, duration: ms })` |
| instant (`duration: 0`) | `map.setView(center, zoom)` | `map.jumpTo(camera)` |
| home pose source | closed over `homeTarget: ViewState` | closed over `homeTarget: ViewState` |

### `setView(state: ViewState)`

| | Leaflet | MapLibre GL JS |
|---|---|---|
| always instant | `map.setView(center, zoom)` | `map.jumpTo(camera)` |

### `flyTo(state: ViewState, options?: NavigationTransitionOptions)`

| | Leaflet | MapLibre GL JS |
|---|---|---|
| animated | `map.flyTo(center, zoom, { duration: s })` | `map.easeTo({ ...camera, duration: ms })` |
| instant (`duration: 0`) | `map.setView(center, zoom)` | `map.jumpTo(camera)` |

### `zoomIn(options?: NavigationZoomOptions)` / `zoomOut(options?: NavigationZoomOptions)`

Modes: `auto` (travel/range), `fov` (perspective FOV only), `dolly` (travel + FOV synchronized). Leaflet and MapLibre GL JS only support `auto`.

| | Leaflet | MapLibre GL JS |
|---|---|---|
| animated | `map.setZoom(n, { animate: true })` | `map.easeTo({ zoom: n, duration: ms })` |
| instant (`duration: 0`) | `map.setZoom(n, { animate: false })` | `map.jumpTo({ zoom: n })` |
| default duration | 250 ms | 250 ms |
| `zoomDelta` | snapped to `zoomSnap` | snapped to `zoomSnap` |

### `orbit(options?: NavigationOrbitOptions)`

Toggle: calling while active stops the orbit. Not supported on Leaflet.

| | Leaflet | MapLibre GL JS |
|---|---|---|
| not supported | no-op | — |
| start | — | `render` loop: `transform.setBearing(bearing - speed·dt)`, fires `move`/`rotate` |
| stop | — | cancel `render` listener |
| drag during orbit | — | allowed — bearing delta applied on top each frame |
| pitch correction | — | eases pitch toward `minPitchDeg` at 60°/s |
| center point | — | current map center (fixed at start) |
| options | `direction`, `revolutionDurationSec`, `minPitchDeg` | `direction`, `revolutionDurationSec`, `minPitchDeg` |

### `alignNorth(options?: NavigationTransitionOptions)`

| | Leaflet | MapLibre GL JS |
|---|---|---|
| action | no-op (always north) | `map.easeTo({ bearing: 0, duration: ms })` |

### `alignNorthNadir(options?: NavigationTransitionOptions)`

| | Leaflet | MapLibre GL JS |
|---|---|---|
| action | no-op | `map.easeTo({ bearing: 0, pitch: 0, duration: ms })` |

## Related Packages

- Presentation-only control chrome and DOM layout live in [`map-controls-layout`](../../map-controls-layout/README.md).
- Canonical `ViewState` adapters, providers, and runtime bridges live in [`view-state`](../view-state/README.md).
- Leaflet-native low-level map helpers live in [`engines/leaflet`](../../engines/leaflet/README.md).
- MapLibre GL JS-native low-level helper guidance lives in [`engines/maplibre-gl`](../../engines/maplibre-gl/README.md).

## Preferred Final Package Topology

Once more than one runtime adapter is productized, the intended end state is one engine-agnostic shared shell package plus one explicit runtime sibling package per mapping engine.

```text
libraries/mapping/engines-interop/navigation-controls/
  src/lib/contracts/*
  src/lib/dom/*
  src/lib/mount/*

libraries/mapping/engines-interop/navigation-controls/maplibre/
  src/lib/runtime/*

libraries/mapping/engines-interop/navigation-controls/leaflet/
  src/lib/runtime/*
```

Dependency direction:

- `navigation-controls` stays mapping-engine-agnostic
- `navigation-controls/maplibre` depends on `navigation-controls` plus MapLibre-native helper packages
- `navigation-controls/leaflet` depends on `navigation-controls` plus Leaflet-native helper packages
- runtime sibling packages do not depend on each other

Why this shape is preferred:

- the shared control contract, DOM, and skinning seam stay stable even if one mapping engine is retired later
- engine-native behavior stays localized instead of leaking into the shared control package
- apps and playgrounds opt into runtime bindings explicitly instead of inheriting every engine dependency through the shared shell

## Planned Internal Split

Inside the current shared package, the temporary internal split is:

- `src/lib/contracts/*`
  Shared callback contracts and non-visual control types.
- `src/lib/dom/*`
  React-free DOM and SVG helpers for the minimal shared control block.
- `src/lib/mount/*`
  Pure host/container mounting for shared controls without Storybook chrome.
- `src/lib/runtime/leaflet/*`
  Leaflet runtime bindings.
- `src/lib/runtime/maplibre/*`
  MapLibre GL JS runtime bindings.

## Current Minimal API

Already available:

- `NavigationMethods<TView>`
- `NAVIGATION_ACTIONS`, `NAVIGATION_ZOOM_MODES`, `NAVIGATION_ZOOM_DIRECTIONS`, `NAVIGATION_ORBIT_TARGETS`, `NAVIGATION_COMPASS_CURSORS`
- `runNavigationAction(methods, action)`
- `mountNavigationControlsOverlay(host, options)`

Intended consumer pattern:

1. Compose one framework-bound `methods` object from the `map`.
2. Keep buttons framework-agnostic.
3. Buttons call generic actions such as `zoom-in`, `go-home`, or `orbit`.
4. Interop switching swaps the bound `methods` object when the active mapping engine changes.

## Build

```sh
nx build engines-interop-navigation-controls
```

## Test

```sh
nx test engines-interop-navigation-controls
```

## Lint

```sh
nx lint engines-interop-navigation-controls
```
