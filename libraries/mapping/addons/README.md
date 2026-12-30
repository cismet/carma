# @carma-mapping/addons

Addons extend a map app per route (in the geoportal: per Fachzwilling) without
touching the app itself. Every addon is declared in the route config as a
uniform pair:

```ts
{ kind: "<addon kind>", config: { /* kind-specific config */ } }
```

The `kind` selects a component registered in
[`registry.ts`](./src/lib/registry.ts); the `config` is the typed payload for
that kind. A kind whose config is entirely optional may be declared as the bare
kind instead, which is how a route asks for the addon's own defaults:

```ts
addons: ["cameraRestriction"]; // same as { kind: "cameraRestriction" }
```

The shorthand is typed (`BareAddonKind`): only kinds whose config is fully
optional accept it, so it can never drop a config a kind needs. Both forms may
be mixed in one list, and both declaration sites (`addons` and `tools`) take
`AddonEntry`, which is the union of the two. The wiring lives in `src/lib`, the addons themselves in `src/addons`,
so the second folder is the list of what actually exists:

| File                   | Role                                                     |
| ---------------------- | -------------------------------------------------------- |
| `lib/registry.ts`      | Kind, config and state channel types plus the kind -> entry lookup |
| `lib/AddonHost.tsx`    | Mounts the active route's addons                         |
| `lib/CarmaMapWithAddons.tsx` | `CarmaMap` with an addon host, for apps beyond the geoportal (see "Apps without a store") |
| `lib/use-app-layers.ts` | The layers and base maps of such an app as part of the carma API |
| `lib/TargetAddonHost.tsx` | Mounts one addon declared on a stack entry            |
| `lib/target-addons.ts` | Trigger ids and the entry lookups the layer button needs |
| `lib/AddonStateContext.tsx` | Typed hooks over the shared addon state (see below) |
| `lib/addon-overrides.ts` | What the `addonManager` may switch on or off, applied by the host |
| `lib/addon-overrides-storage.ts` | Keeps those switch positions in `localStorage`, per route |
| `lib/addon-api.ts` | The API functions each addon brings, described (see "Bring API functions") |
| `lib/AddonApi.tsx` | Makes those known and carries out `addons.*` and `workflows.*` |
| `lib/stackedSources.ts` | Finds the layer stack's sources and where each one's tile set lives |
| `lib/featureIndex.ts` | Ranks features against the tilesets' `features.json` (see below) |

| Addon                       | Kind                                                     |
| --------------------------- | -------------------------------------------------------- |
| `addons/AddonManager/`      | switchboard for the addon system (see below)             |
| `addons/MapBasics/`         | no UI, always on: the map itself in the carma API (position, flights, 3D camera, home view) |
| `addons/CameraRestriction.tsx` | whether the maplibre camera stays north-up and flat    |
| `addons/GazetteerSource.tsx` | extra source for the default gazetteer search           |
| `addons/GazetteerMode.tsx`  | extra mode in the gazetteer mode dropdown                |
| `addons/HomeOverride.tsx`   | moves the home button's target and tooltip for this route |
| `addons/NearestFeature/`    | "In der Nähe" mode in the search bar: pick a category, get the nearest ones |
| `addons/NearestFeature/categories/` | one addon per category the mode offers ("Apotheken") |
| `addons/OriginSearch/`      | the "von wo?" search: where the user starts from (see below) |
| `addons/DataLayersApi/`     | no UI: puts own MapLibre styles on the map as layers, through the carma API |
| `addons/MeasurementsApi/`   | no UI: reads, draws and deletes measurements through the carma API |
| `addons/Routing/`           | puts the camera on the route in focus and follows the user along it (see below) |
| `addons/LocationSimulator/` | dev only: a pretend GPS receiver that drives along the route (see below) |
| `addons/RouteScenarios/`   | dev only: fixed test routes from a dropdown, with their own "Starten" (see below) |
| `addons/RouteToPoint/`      | a long press on the map offers a route from the user's position to that point (see below) |
| `addons/RoutePreview/`      | shared by the two above: the line, the fit and the start card for a route without an info box |
| `addons/VectorHighlight.tsx` | highlight/dim mode for the maplibre map                 |
| `addons/LayerVisibility.tsx` | per-member visibility toggles for a group               |
| [`addons/MapStyle3d/`](./src/addons/MapStyle3d/README.md) | optional draped map style and floating labels over terrain and 3D tiles |
| `addons/LibreTerrain.tsx`   | terrain for the maplibre map: a toggle button, or on whenever the camera is free |
| `addons/ShadowSimulation/`   | daylight-clamped sun control for MapLibre and Three.js content   |
| `addons/TiltShift/`         | tilt-shift ("miniature") look for the 3D view: blurred bands above and below a sharp strip, a CSS backdrop filter over the map, drawn only while the camera is free. On while mounted, so switched like any addon; `tiltShiftControl` adds a button that does so, `?ff=debug` the sliders |
| `addons/ObliqueViewer/`     | Schrägluftbilder on the maplibre map: the image nearest the centre, its footprint, and a preview aligned with the camera |
| `addons/TiltShift/`         | tilt-shift ("miniature") look for the 3D view: blurred bands above and below a sharp strip, a CSS backdrop filter over the map; the bands are caged (`TiltShiftOverlay`), so without cage it draws nothing and the button stays away. On while mounted, so switched like any addon; `tiltShiftControl` adds a button that does so, `?ff=debug` the sliders |
| `addons/FeatureKeyboardNav.tsx` | arrow-key navigation over vector features (`feature-keyboard-nav/` holds its parts); `?ff=keyboardNavExplain` shows what it measures: dots, lines with numbers, the readout |

An addon that needs more than one file gets its own folder there
(`addons/CameraTour/index.tsx` plus its parts).

## The two declaration sites

The same registry serves both. Where a kind is declared is what decides how it is
mounted and what it acts on; there is no `scope` field.

| Declared on                             | Mounted by         | `target` | Lifetime                        |
| --------------------------------------- | ------------------ | -------- | ------------------------------- |
| a route's `addons: AddonEntry[]`        | `AddonHost`        | `null`   | the whole route                 |
| a stack entry's `tools: AddonEntry[]`   | `TargetAddonHost`  | that entry | while the entry is in the stack |

A kind that needs a target guards on it rather than assuming one, which is also what
lets one kind serve both sites.

### Route addons

1. A route config declares `addons: AddonEntry[]`. In the geoportal that is
   `FachzwillingRoute` (see
   `apps/shared/carma-twin/src/app/constants/fachzwillinge/index.ts`).
2. `main.tsx` resolves the active route and passes its addons to `App`, which
   hands them to `CarmaMapProviderWrapper`. The wrapper mounts `AddonProvider`
   (from `@carma-mapping/contexts`), which provides the list and the shared
   addon state to the whole tree; that is the only place the list is passed.
3. `MapWrapper` renders a bare `<AddonHost />` **inside `ControlLayout`**. The
   host reads the list from the provider, looks each addon's `kind` up in
   `addonRegistry` and mounts the component with the shared interaction props.
4. When the user navigates to another route, the host unmounts the components;
   an addon's entire lifecycle is its mount time, cleanup belongs in its effect
   teardowns. The shared addon state is scoped the same way (see below).

### Apps without a store

Any `CarmaMap` app can have addons. It uses `CarmaMapWithAddons` in place of
`CarmaMap` (MapLibre only) and names its addons in a prop:

```tsx
import { CarmaMapWithAddons } from "@carma-mapping/addons/carma-map";

const ADDONS: AddonEntry[] = [
  { addon: "attribution", config: { mode: "transient" } },
];

<CarmaMapWithAddons appKey="stadtplan" addons={ADDONS} libreLayers={layers} />;
```

- **The Redux store is optional.** `AddonProvider` takes it as `store`; the
  geoportal passes its own. An addon that works on the geoportal's state is in
  the `StoreAddonKind` type and has `needsStore: true` in the registry, the
  type checker asks for both. Its `store` prop is then never undefined, and in
  an app without a store it is left out. Every other addon gets
  `Store | undefined`.
- **An entry's `availability` is not looked at here.** The geoportal filters its
  lists itself (`filterAddonsByAvailability`); an app that wants an addon on
  some deployments only leaves it out of the list on the others, as the
  stadtplan does with `assistantBridge`.
- **The addon `map` is always on** (`alwaysOn` in the registry), whatever the
  list says. It is what makes `mapping2D.flyTo` and the like work.
- **Layers** are those of the `libreLayers` prop, by `carmaLayerId`, else by
  name. The API can hide and show them for the session. Base maps are those of
  the settings menu, unless the app sets `backgroundLayers` itself.
- **It costs build size**, which is why it is a component of its own and not a
  prop on `CarmaMap`: the registry brings all addons and cage. The host loads
  after the map, but code it shares with the start stays there. The stadtplan
  went from 2.38 to 2.72 MB (gzip) at the start.
- For `window.carma` the app sets it in its `main.tsx` when
  `exposesCarmaGlobal(import.meta.env.DEV)` says so, and adds
  `carmaApiJson(addonApiFunctions)` to its Vite plugins for `api.json`.

### Workflow tools

A workflow declares `tools`, which travel
`WorkflowDefinition.tools` -> `Item.tools` -> `LayerGroup.tools`, so the addons land
on the group the workflow creates. Entries may be a bare kind or the full
`{ kind, config }` form.

`@carma-mapping/layers` types this field as the structural `ToolEntry`, not as
`AddonEntry`, because typing the layer contract against this registry would make the
two libraries circular. Declaration sites keep full kind checking by narrowing the
`WorkflowPerspective<TTool>` type parameter, as the geoportal does with
`WorkflowPerspective<AddonEntry>`.

**A launched tool survives a reload.** A workflow the user has launched is still
on the map after a page refresh, on every route and for every kind, in the
state it was left in. This is a rule of the library, not a per-workflow feature
request: the layer bar row comes back through the host's own layer-list
persistence, and the tool's channel state is mirrored into `localStorage` and
seeded from there on the next load, the way the addon manager
(`lib/addon-overrides-storage.ts`) does it. A row that comes back without its
running addon is the bug, not a stale row to clean up. Session-only state is not
an option for anything a workflow card can launch; a tool that has nothing else
to restore still stores that it is on and what it was launched with.

### Layer tools

A single layer entry carries `tools` the same way, from its catalog item or from
the `carmaConf` of its vector style (`parseToMapLayer` in
`@carma-mapping/utils`). The geoportal mounts those through the same
`TargetAddonHost`, with the layer as the target, so one kind can be declared on a
route, on a workflow's group and on a single layer without knowing the
difference. `FeatureKeyboardNav` is written that way: its scope is whatever its
declaration site gives it, and its picking core never learns which one that was.

### Workflow layers

The comparison takes a different road, which is where the other tools are
headed: a **workflow layer**, one layer button that carries the tool's
definition *and* the layers it acts on, and behaves like any layer from then
on. The plan and the rules are in `docs/workflow-layer-plan.md`; the short
version:

- A workflow layer is a plain `LayerGroup`. Its `layers` are the members, its
  `tools` hold one entry, the kind with the definition as its config
  (`{ addon: "comparing", config: <CompareDefinition> }`). Hide, remove,
  reorder, opacity, persistence, favorites and the additive share are the
  group's. The kind registers no trigger: a saved workflow is a layer the
  user cannot edit for now, and its button opens the info view, which is
  why `capture` also hands over a `description`.
- A kind opts in with `workflow` on its registry entry (`lib/workflow.ts`):
  `capture` turns the running state into a definition plus member ids,
  `seed` reads a definition back out of a tool config, `Engine` binds one
  group to the kind's channel, `exclusive` says only one group of the kind
  runs at a time.
- `lib/WorkflowGroupHost.tsx`, mounted by `AddonHost` on every route, mounts
  one `Engine` per workflow group in the host's stack and publishes what runs
  and what is paused on the `workflowActivity` channel. A group is active
  while it is visible; for an exclusive kind only the topmost visible one.
- `lib/CaptureWorkflowButton.tsx` is the "Als Layer speichern" button a pane
  renders; it asks for a title and hands the group to the host through
  `carma.mapping2D.createWorkflowGroup`. Edits go back into the group with
  `carma.mapping2D.updateStackEntry`.

A comparison that is switched on but not saved is session state: it has its
transient `__comparing__` row, which steps aside while a comparing group runs,
and is neither persisted nor shared. The channel is no longer mirrored into
`localStorage`; the group is the only thing that survives a reload.

## Where an addon's UI ends up

What the four UI surfaces of a map app look like, and which of them an addon may
put its own UI on, is [`ADDON-UI.md`](./ADDON-UI.md). This section is only about
the mount point the registry decides.

There is no `surface` field. One optional registry field decides where an addon's `Component` is mounted; what that component may put on screen, and where, is `ADDON-UI.md`'s business:

| Entry                        | Clicking the trigger     | Renders                                |
| ---------------------------- | ------------------------ | -------------------------------------- |
| `trigger` with `onClick`     | runs the action at once  | nothing; the kind needs no `Component` |
| `trigger` without `onClick`  | toggles the kind's panel | `Component`, in the interaction view   |
| no `trigger`                 | (nothing to click)       | `Component`, mounted by the addon host; its UI goes where `ADDON-UI.md` allows (a `<Control>` button, a layer bar row and its ribbon) |

Because each entry has exactly one mount point, a tool with a trigger is never also
mounted headlessly.

**The control-column button needs nothing from the registry.** `Control` from `@carma-mapping/map-controls-layout` registers its children with the layout rather than rendering them in place, so an addon mounted by `AddonHost` can put its on/off button into the column itself:

```tsx
export const SomeKind = ({ config }: AddonComponentProps<"someKind">) => (
  <Control position="topleft" order={85}>
    <SomeToggleButton {...config} />
  </Control>
);
```

This works because `AddonHost` is mounted inside `ControlLayout`. `Control` accepts any corner and any child, but a panel with settings in a corner is not one of the surfaces `ADDON-UI.md` allows: settings go into the interaction view, opened from a layer bar row or, for an engine a layer launches, from that layer's button.

Every addon is a component; there is no separate config-derivation path. The
gazetteer kinds work by registering their sources/modes through
`carma.gazetteer` at runtime (see below); the `GazDataProvider` merges them
into its config and reloads.

## Taking a decision over from the app

An addon that should change how the app's own map behaves does not ask the app
for a hook. It overrides the decision where the map engine keeps it, and the
app keeps passing its own props unchanged.

`cameraRestriction` is the worked example. `@carma-mapping/engines/maplibre`
keeps the camera restriction per map instance, with the app's props as the base.
Addon writers publish through the package-local priority coordinator so one
addon's cleanup cannot erase another addon's active decision:

```tsx
useEffect(() => {
  if (!libreMap) {
    return;
  }
  setAddonCameraRestriction(libreMap, owner, { restricted, maxPitch });
  return () => {
    setAddonCameraRestriction(libreMap, owner, null);
  };
}, [libreMap, restricted, maxPitch]);
```

The engine applies the effective value and publishes it, so map controls read
what is true (`useCameraRestriction(map)`) instead of re-deriving it from the
app's config, and the unmount cleanup hands the decision back on a route switch.
A base the app marked as forced cannot be overridden, which is how app modes
that depend on a locked camera (print) stay safe from route configuration.

`freeCamera` is the explicit highest-priority addon policy. It enables the full
MapLibre pitch range (0–180°), rotation, and the unclamped terrain-centre mode
needed beyond 90°. It deliberately permits looking beneath terrain. It does not
override a forced app lock or unrelated data/zoom bounds, and unmount restores
the next addon policy plus the prior centre-clamping state. Registration alone
does not mount it: no route declares it by default, and the addon manager offers
it as an initially-off opt-in.

Use this shape rather than an addon-state channel whenever the consumer is the
app or the engine; channels are for addons talking to each other.

`homeOverride` is the same shape one level up: the decision (where the home
button leads) is not the engine's but the app's, so the override lives in
`@carma-mapping/engines-interop/view-state` and the addon sets it through the
public api instead of importing the store:

```tsx
useEffect(() => {
  carma.mapping.setHomeOverride({ lat, lng, zoom, tooltip });
  return () => {
    carma.mapping.setHomeOverride(null);
  };
}, [carma, lat, lng, zoom, tooltip]);
```

The bridge in `@carma-mapping/portals` implements `setHomeOverride` by writing
the override store; the app's home button reads it with `useHomeViewOverride()`
and merges it over its own home view, so fields the caller omits stay the app's.
That keeps the addon free of app imports and the app free of addon imports.

## Shared addon state

Addons are isolated by default: each gets its props and shares nothing with its
siblings. The shared addon state is the opt-in way for them to cooperate; the
intended split is a headless addon that analyzes the map and writes what it
found, and UI addons that read it and display it.

```tsx
const [mapInsights, setMapInsights] = useAddonState("mapInsights");
```

**Channels are typed.** `AddonStateMap` in `registry.ts` declares one key per
channel, the same one-line cost `AddonConfigMap` asks for a config; the value
type of `useAddonState(key)` and its setter is inferred from the key. The
setter accepts a value or a functional update (React's `useState` contract,
including the caveat for function-valued channels) and bails out on
`Object.is`-equal writes.

**The provider comes with the framework.** `CarmaMapProviderWrapper` mounts
`AddonProvider` and hands it the route's addons; apps wire nothing. The
provider and its contexts are a generic, string-keyed core living in
`@carma-mapping/contexts`, because portals must not depend on this library
(`portals -> addons -> fuzzy-search -> portals` would be circular); this
library's `lib/AddonStateContext.tsx` is the typed surface over that core and
the only import addon authors need. Rendering without a provider is not an
error: reads see an empty snapshot, writes are dropped with a dev hint.

**State is scoped to the route.** The provider keys its state on the `addons`
identity, so switching routes starts from an empty map and one route's addons
never see another's values. Route configs are static module objects, which is
what makes that identity stable; a route building its list inline can pass an
explicit `scopeKey` to the provider instead.

**Producers and consumers declare their channels.** A registry entry names the
channels it writes (`provides`) and reads (`requires`):

```ts
export const addonRegistry = {
  // ...
  mapInsightsSource: { Component: MapInsightsSource, provides: ["mapInsights"] },
  mapInsightsPanel: { Component: MapInsightsPanel, requires: ["mapInsights"] },
};
```

`AddonHost` checks the route's list in dev and warns when a `requires` is not
covered by any sibling's `provides`, so a consumer configured without its
producer surfaces in the console instead of as a silently empty panel.

## The addon manager

`addonManager` lists every kind in the registry with a switch per row, so a
route's setup can be inspected and changed while the map is running. Open it
with `Ctrl+Alt+A` (`Cmd+Alt+A` on mac) or, where the route enables the button
(`showControl`), with the puzzle piece in the map's control column. The
geoportal declares it in `DEFAULT_ADDONS` with the button off, so it is there in
every route without showing a debug button to visitors.

**The switches really mount and unmount.** They write the `addonOverrides`
channel, and `AddonHost` subtracts the suspended kinds from the route's list and
appends the switched-on ones before mounting. It is the one channel the host
itself reads rather than a sibling addon.

**The switch positions survive a reload.** The addon state map itself is
session-only, so the manager mirrors the channel into `localStorage`
(`lib/addon-overrides-storage.ts`) and seeds from there on the next load. One
shared entry (`ADDON_OVERRIDES_STORAGE_KEY`), because the stored state names
kinds rather than positions in a list: editing a route's addons keeps every
switch position, and a newly declared kind is in neither list and therefore
mounts. A route that wants its own set names it on the manager entry,
`{ kind: "addonManager", config: { storageKey: "carma::addonOverrides::demo" } }`.
Only the on/off decision is stored, never a config: a declared addon switched
back on is mounted from its route entry again, with exactly the config the route
declares.

Three kinds of row cannot be switched, each with a tooltip saying why: the
manager itself (there would be no way back), trigger addons such as
`zoomToExtent`, which are mounted per layer by `TargetAddonHost` and not per
route, and undeclared kinds whose config is required, since there is nothing to
mount them with. A caged kind in a build without cage is none of those: it is a
route addon like any other and stays switchable, the row just says "nicht im
Build" because there is no component behind the switch. The last set is `SWITCHABLE_KINDS` in `lib/addon-overrides.ts`,
typed `readonly BareAddonKind[]`, so listing a kind that needs a config there is
a compile error.

A minimal producer is an effect that publishes, a minimal consumer a component
that reads:

```tsx
export const MapInsightsSource = ({
  libreMap,
}: AddonComponentProps<"mapInsightsSource">) => {
  const [, setMapInsights] = useAddonState("mapInsights");
  useEffect(() => {
    if (!libreMap) {
      return;
    }
    const publish = () => setMapInsights(analyze(libreMap));
    publish();
    libreMap.on("moveend", publish);
    return () => {
      libreMap.off("moveend", publish);
    };
  }, [libreMap, setMapInsights]);
  return null;
};

export const MapInsightsPanel = (
  _props: AddonComponentProps<"mapInsightsPanel">
) => {
  const [mapInsights] = useAddonState("mapInsights");
  return mapInsights ? <Readout {...mapInsights} /> : null;
};
```

Addon state uses the shared React context from dev; writes can re-render readers
of other channels. Shadow startup state is initialized by the addon and then
restored by the Geoportal hash-sync effect. Per-key subscriptions are deferred
to a separate PR, not required for map lifecycle gating.
`useAddonStateSnapshot()` reads the whole
channel map at once for callers outside the addon components (the layer-button
trigger path, once it derives from state); addons themselves should read
single channels.

## Creating a new addon kind

### 1. Add the config type

In `registry.ts`, extend `AddonConfigMap` with the kind's name and config type:

```ts
export type AddonConfigMap = {
  gazetteerSource: GazDataSourceConfig;
  gazetteerMode: GazDataAdditionalModeConfig;
  cameraTour: CameraTourConfig; // new
};
```

`Addon` and `AddonComponentProps` update automatically; route configs get full
type checking on the new `config` shape, and the registry will not compile
until the new kind has a component.

### 2. Write the component

Create the component in `src/addons` (one file per kind, or a folder per kind if
it needs several) and export it from `src/index.ts`. It receives
`AddonComponentProps<"yourKind">` and typically renders `null`; it interacts
with the app through its props:

```tsx
import { useEffect } from "react";
import type { AddonComponentProps } from "../lib/registry";

export const CameraTour = ({
  config,
  carma,
  leafletMap,
  libreMap,
  store,
  target,
}: AddonComponentProps<"cameraTour">) => {
  useEffect(() => {
    // imperative carma api: mode switching, layers, camera, ui
    carma.mapping2D.flyTo(config.start.lat, config.start.lng, config.zoom);

    // raw map instances of the two 2d engines; only the active engine's map is
    // set, so keep them in the effect deps and guard on the one you need
    libreMap?.on("moveend", handleMoveEnd);

    if (!leafletMap) {
      return;
    }
    leafletMap.on("moveend", handleMoveEnd);

    // the host app's redux store, for reads and dispatches outside react;
    // it is untyped here, so cast to the app's state where you need it
    const uiMode = (store.getState() as AppState).ui.mode;

    return () => {
      libreMap?.off("moveend", handleMoveEnd);
      leafletMap.off("moveend", handleMoveEnd);
    };
  }, [config, carma, leafletMap, libreMap, store]);

  return null;
};
```

The shared props are:

| Prop         | Type                        | Use for                                                     |
| ------------ | --------------------------- | ----------------------------------------------------------- |
| `config`     | `AddonConfigMap[K]`         | The addon's own config from the declaration                 |
| `carma`      | `typeof carma` (@carma-api) | Imperative api: map mode, layers, camera, ui, gazetteer     |
| `leafletMap` | `LeafletMap \| null`        | The leaflet map instance, `null` while it is unmounted      |
| `libreMap`   | `maplibregl.Map \| null`    | The maplibre map instance, `null` while it is unmounted     |
| `store`      | `Store` (redux)             | Redux reads/dispatches outside the react tree               |
| `target`     | `LayerStackEntry \| null`   | The stack entry the addon acts on; `null` for route addons  |

`target` is what lets one kind serve two declaration sites. An addon declared in a
route's `addons` acts route-wide and receives `null`; the same kind declared in a
stack entry's `tools` receives that entry. A kind that needs a target should guard on
it rather than assume one.

`GazetteerMode` is the canonical example of an addon that extends the
app through the carma api; `addMode`/`addSource` return their remover,
so the registration is exactly one effect:

```tsx
export const GazetteerMode = ({
  config,
  carma,
}: AddonComponentProps<"gazetteerMode">) => {
  useEffect(() => carma.gazetteer.addMode(config), [config, carma]);
  return null;
};
```

Because the host renders inside the full provider tree, addon components may
also use hooks directly when that is more convenient: `useSelector` /
`useDispatch`, `useGazData`, cesium context hooks, etc. Prefer the props for
anything they already cover; they keep the component decoupled from app
internals.

### 3. Register the component

```ts
import { CameraTour } from "../addons/CameraTour";

export const addonRegistry: {
  [K in AddonKind]: AddonRegistryEntry<K>;
} = {
  gazetteerSource: { Component: GazetteerSource },
  gazetteerMode: { Component: GazetteerMode },
  cameraTour: { Component: CameraTour },
};
```

The entry is a record rather than the component alone so a kind can declare metadata
the host needs before the component renders.

### 4. Optionally, opt in to a trigger

A kind that should be opened from a stack entry adds `trigger`: an icon the
entry's layer button renders next to its title. The component then renders as
that trigger's panel:

```ts
export const cameraTourTrigger: AddonTrigger<"cameraTour"> = {
  icon: faVideo,
  label: ({ config }) => config?.buttonLabel ?? "Kameratour",
  // optional count on the trigger
  badge: ({ target }) => stops(target).length,
  // no trigger when this target cannot support the kind
  isApplicable: ({ target }) => stops(target).length > 0,
};
```

`label`, `badge` and `isApplicable` receive `{ config, target }`, so the trigger can
reflect the entry it belongs to. `isApplicable` returning false hides the trigger
entirely, which is also what makes a target-dependent kind harmless if it is ever
declared on a route, where `target` is `null`.

**Action kinds: do the thing on click, open nothing.** Add `onClick` and the trigger
behaves like the measurement layer's layerbar actions rather than a panel toggle. The
kind then needs no `Component`, and its entry is just the trigger:

```ts
export const zoomToTrigger: AddonTrigger<"zoomTo"> = {
  icon: faSearchLocation,
  label: ({ config }) => config?.buttonLabel ?? "Auf die Gruppe zoomen",
  isApplicable: ({ target }) => Boolean(unionExtent(target)),
  onClick: ({ target, carma }) => {
    const extent = unionExtent(target);
    if (extent) {
      carma.mapping2D.fitBounds(...extent);
    }
  },
};

export const addonRegistry = {
  // ...
  zoomTo: { trigger: zoomToTrigger },
};
```

`onClick` additionally receives `carma`, so an action can reach the app without a
component around it. Prefer an action over a panel holding a single button.

`zoomTo` is the canonical example of both features: it is an action, and it hides
its own trigger when no member layer's service declared an extent, so the button never
appears with nothing to do.

### 5. Declare the addon

Either on a route, or on a workflow, or both. On a route, in the app's route config
(geoportal: `apps/wuppertal/geoportal/src/routes/<route>.ts`):

```ts
export const bodenFachzwilling: FachzwillingRoute = {
  path: "boden",
  // ...
  addons: [
    {
      kind: "gazetteerMode",
      config: {
        key: "bplaene",
        label: "Bebauungspläne",
        // ...
      },
    },
    { kind: "cameraTour", config: { start: { lat: 51.256, lng: 7.15 }, zoom: 16 } },
    // kinds whose config is optional: the bare kind asks for their defaults
    "vectorHighlight",
  ],
};
```

On a workflow, in the same route file's `perspectives`, with the same two forms:

```ts
workflows: [
  {
    id: "einrichtungen",
    title: "Gesundheitseinrichtungen",
    layers: ["wuppPOI:poi_krankenhaeuser", "wuppInfra:apotheken"],
    tools: [
      "layerVisibility",
      { kind: "zoomTo", config: { buttonLabel: "Auf die Gruppe zoomen" } },
    ],
  },
],
```

Each declared tool with a `trigger` gets its own icon in the group's layer
button, in declaration order. Opening one closes the others.

That is all; there is no further wiring.


### 6. Optionally, bring API functions

An addon can add functions to the carma API (`carma.call`, the AI bridge, e2e
tests) while it runs. Three steps:

1. Describe them in a file of their own next to the addon, e.g.
   `FloodSimulation/flood-api.ts`: name, title, description, zod schemas, `ai`
   and `readOnly`, each `as const satisfies ApiFunctionDescription`. Data only:
   the geoportal's Vite config reads the file for `api.json`, so it imports
   nothing but `zod`, types and relative files of the same sort
   (`lib/addon-api.spec.ts` fails otherwise).
2. List them in `ADDON_API` (`lib/addon-api.ts`) under the addon's kind. From
   then on they are known everywhere, also while the addon is off: a call is
   answered with `unavailable` and the name of the addon to switch on.
3. Register the code while the addon is mounted:

```ts
useEffect(
  () => registerApiFunctions([defineApiFunction({ ...floodApi.getState, run })]),
  []
);
```

Keep them few: one function that reads the state and one `set` in which
everything left out stays as it is, rather than one per button. `set` answers
with the state once the change is visible (`lib/wait-until.ts`), so a caller
needs no pause of its own.

What there is today:

| Kind               | Functions                                                |
| ------------------ | -------------------------------------------------------- |
| `comparingControl` | `compare.getState`, `compare.set`                        |
| `dataLayersApi`    | `dataLayers.add`, `dataLayers.remove`                    |
| `floodSimulation`  | `floodSimulation.getState`, `floodSimulation.set`        |
| `measurementsApi`  | `measurements.list`, `measurements.add`, `measurements.remove` |
| none, always there | `addons.list`, `addons.set`, `workflows.list`, `workflows.save`, `workflows.delete`, `workflows.run` |

`dataLayersApi` and `measurementsApi` have no UI; they exist to bring their
functions. The geoportal mounts both on dev servers, the dev deployment and PR
previews. `addons.set` switches any addon with the locks of the manager panel
and answers once the addon's functions are there; an addon flagged `blockAgents`
is refused to an AI by the bridge.

## Simulating a build without cage

Some addons are implemented in the closed-source cage repo and reached through
`lib/caged-addons.ts`, which yields `undefined` for each of them when cage is
not in the checkout. Every consumer therefore has a fallback, and a developer
with cage linked in never sees one.

`#/<route>?ff=nocage` makes this checkout behave like one without cage: the cage
badge disappears and `useCreateBlendLayer` yields nothing, so `timeSlider` drops
to its tiled WMS layer and snaps to whole steps. Branch on `useIsCagedAvailable`
or `useCreateBlendLayer` rather than on the raw module exports, or the addon
will not follow the flag.

The flag is a simulation, not the real thing: the registry still holds the caged
components, so the addon manager keeps listing them as implemented, and cage's
own code is still in the bundle. For the ground truth, run
`099-cage/unlinkingHotlinkForDeveloping.sh` and restart the dev server.
## How "what is nearest" is answered

`nearestFeature` ranks against `lib/featureIndex.ts`: no tiles are read, no
geometry is compared, and a search costs no requests at all.

| | `lib/featureIndex.ts` |
| --- | --- |
| reads | the tileset's `features.json`, once per tileset |
| ranks by | the feature's bounding box |
| completeness | the whole layer, always |
| cost per search | none |
| needs | the pipeline's `FEATURE_INDEX=true` for that layer |

`features.json` is what the tiling pipeline's `buildFeatureIndex.js` writes next
to `metadata.json`: one id, one source-layer and one bounding box per feature,
about 25 bytes each, columnar. One request per tileset, none per search.

It carries no properties by default, which is why the names are read back off
the drawn features (see below). A layer may opt into **property columns** in the
pipeline (`FEATURE_INDEX_PROPERTIES=heute,morgen`), which is what lets a
category filter before ranking; see "Filtering a category" below. Tiles that
MapLibre fetches to *draw* the layer are unrelated and unaffected by any of
this.

Picking a row **clicks the hit on the map**, where it is drawn, so the host app
answers with the info box it shows for any other click on that feature; see
"Picking a hit" below.

The box is why this scales to a source that could never be read as tiles, such
as ALKIS with its 512k features and tens of megabytes per low-zoom tile: it is an
exact answer for a point layer and a lower bound for everything else, so a
feature can be ranked slightly too high but never too low, and a point inside a
parcel still scores zero. A source whose tileset publishes no index drops out of
the ranking entirely and is reported in the result's `statuses`.

## The mode it puts that in: "In der Nähe"

`nearestFeature` is a **dynamic gazetteer mode**: where `gazetteerMode` declares
`sources` that are preloaded and fuzzy searched, this one declares a
`resolve(input)` that answers every input itself, because its entries depend on
the map rather than on a file. Everything else about a mode (label, icon,
placeholder, the Esc-Esc cycle) is unchanged, and the contract lives in
`@carma-mapping/fuzzy-search` (`DynamicSearchGroup` / `DynamicSearchOption`):
rows are plain data (`label`, `detail`, `hint`, `drilldown`, `item`, `onPick`),
so every dynamic mode reads the same in the dropdown.

The mode has two stages, like the land-parcel search. The first lists the
published categories; picking one drills down into the nearest features of that
category, with what it takes to drive there on the right. A dynamic drilldown closes the
dropdown while the next stage is being resolved: it may take a while, and a
dropdown still showing the stage that was just picked reads as if nothing
happened, so the input's spinner is the only thing running and the answer opens
it again. Picking a result runs its `onPick`, which clicks that feature on the
map rather than handing it to the search: the map has already been fitted to all
hits, and the index carries a bounding box rather than the position a gazetteer
marker would need. A dynamic mode that does want the map to travel sets `item`
instead.

Getting back out of a stage is the button left of the input, which is the mode
picker while the input is empty and a **✕** while a dynamic mode has anything in
it: it empties the input, asks the mode again with nothing in it and opens the
dropdown on the answer, so going from "Apotheken" to "Krankenhäuser" is one
click and a pick. The search does no more than that; a mode is asked with an
empty input whether the ✕ did it or the user did, so what a mode put on the map
it takes back on its own. `NearestFeature` does it in `resetRun`: the drawn
routes go, the selection is cleared and the run is forgotten, by the ✕, by the
input being emptied by hand and by the mode being left, so no way back leaves
the map in a different state than another.

Picking a category runs one sequence, every time the stage is entered; nothing
is cached between searches. Only the rows of the run that just happened are held
on to, so typing after that filters what is already there instead of re-ranking
and moving the map per keystroke:

1. **the layer is put on the map** when it is not on it
   (`carma.mapping2D.hasLayer` / `addLayer`), then the style is waited for,
   because the ranking only sees sources the style actually has;
2. **the ranking** (`collectNearestFromIndex`, narrowed to that layer through
   its new `filter` option);
3. **the candidates are routed to** (`routeRanking.ts`), by car, bike or on
   foot, which is what puts them in the order the user sees;
4. **the map is fitted** to the origin and every hit;
5. **the names are read off the drawn features** with `queryRenderedFeatures`;
6. **the map is fitted again**, now around the driven lines as well.

Step 5 is why step 4 exists: `features.json` carries no properties, so the names
have to come from the tiles, and a feature is only queryable once it is drawn.
It is also why step 6 is a second fit rather than a wider first one: a route
that swings out of town would zoom the map far enough out for the hits to stop
being drawn, and their names would go with them.
Which properties make a label is configured per category (`labelProperties`,
`detailProperties`), because every layer names things differently;
`"<Kategorie> #<id>"` is the fallback.

### Nearest by car, bike or on foot, and the routes on the map

`features.json` can only measure as the crow flies, which is what makes it free.
That is a good *candidate* set and a poor order: a river or a valley puts the
nearest pharmacy on the map twenty minutes away by car, and a flight of stairs
makes it a short walk and a long ride. So the straight-line hits stay the
shortlist and each one is routed to once, in parallel, through `fetchRoute` of
`@carma-mapping/routing` (MOTIS, the chosen mode as the only direct mode, and
`maxDirectTime` raised from the service's 30 minutes to two hours so a walk
across town still gets an answer). That is `count` requests per ranking, and
the reason it is not done over the whole layer. A hit the service cannot answer
for keeps its place at the end of the list with its straight-line distance: it
is still one of the nearest, it is only unknown how long it takes to get there.
`routeRanking: false` turns all of it off, and the rows read as they did
before.

Which mode is read off the `routeMode` channel, which the `routeModePicker`
addon below writes; without that addon everything is by car. A new mode
re-ranks the category on screen exactly as a new starting point does (see
below), and the picked route goes on `activeRoute` with the mode it was ranked
by, so the info box note and the navigation show the right icon and the right
instructions.

The routed lines are then drawn (`routeLayer.ts`), which is what makes "twelve
minutes" mean something: one geojson source, a white casing, the routes in grey,
and the picked one in blue on top. Which one is picked is not state of its own,
it is read from the selection: a click on a line picks the hit at its end,
exactly as picking that hit's row does, so the list and the map cannot disagree.
The lines are marked `carmaConf.nonSelectable`, so every click path in the
engine walks past them and what lies under a line stays clickable through it.

### Picking a hit

Selecting a feature through `MapSelectionContext` highlights it and no more. The
info box belongs to the host app, and every host builds it from its own click
handling: the geoportal runs `onSelectionChanged` over the hits of a click and
queries its WMS layers at the clicked position (it runs `LibreMap` with
`disableInternalSelection`). None of that can be reached by naming a feature, so
`pickHit.ts` clicks the feature where the map draws it and the host answers as
it does for any other click, with the right info box for the right layer.

The click is not fired blind at the middle of the bounding box: the middle of a
bent street is not on it, and a symbol sits above its own coordinate. The point
is searched for instead, over a small ring around the middle, and the click goes
to the first one at which the map actually draws this feature. When there is
none the hit is off screen, and picking falls back to `selectFeature()` on
`MapSelectionContext`: highlighted, without an info box, which is what picking a
row did before.

A click on a route line is taken off the DOM on its way down to the map, and not
from the map. A click on a route means "pick the hit at its end", so the map
must not also handle it as a click on the spot the line happens to run through:
the host would put its info box, its marker and its queries there, and the pick
that follows a moment later would race it. Only a click that lands on a line is
taken this way; every other one reaches the map untouched.

Matching a hit back to a catalog layer needs the engine's second stamp:
`metadata["layer-id"]` is the style's own name for the layer (the slugified
style URL, or the built id), so both style paths — `styleBuilder` for the
`merged` layer mode, which is what the geoportal runs, and `styleComposer` for
the `imperative` one — also write `metadata["carma-layer-id"]`, the id the layer
apis speak. `StackedSource` carries it as `carmaLayerId`.

Where "nearby" is measured from is not the mode's own business either: it reads
the `originLocation` channel, which the `originSearch` addon below writes, and
falls back to its `origin` config when nothing published one (the geoportal
route passes its own `DEFAULT_HOME_VIEW_REF` there, so the app's config stays
the source of truth for a route without that addon).

A new starting point re-ranks the category on screen: the routes and the
selection go with the point they were measured from, and the fresh rows are
pushed into the open dropdown. That re-rank hangs on the stage itself
(`stageCategoryRef`, `rankedOriginKeyRef`), not on the last run, because a
starting point can change twice in a row: clearing the origin input publishes
the user's own position, so the second change has to find a stage to re-rank
while the first one's ranking is still in flight. The fallback above is why the
origin input hands the fix back itself rather than publishing nothing and
letting an effect fill it in a render later: for that render the channel is
empty, and a consumer reading it measures from its own default instead, which
is neither the address that was cleared nor the position it is going back to.

### A category is an addon of its own

The mode declares no categories. Each one is a headless addon that publishes
its **name, icon and layer** on the `nearestFeatureCategories` channel and
renders nothing:

```ts
addons: [
  { kind: "nearestFeature", config: { origin } },
  "nearestFeatureApotheken",
  "nearestFeatureBahnhoefe",
  "nearestFeatureKrankenhaeuser",
]
```

So a route mixes and matches the categories it wants, the addon manager can
switch one off without touching the mode, and a new category is a copy of
`categories/Apotheken.tsx` with another definition, plus its kind in the
registry.

A category whose layer does **not** own its tileset names its own index with
`featureIndexUrl`. The ranking otherwise reads the `features.json` of the
directory the tiles come from, which is the whole tileset: right for a layer
tiled on its own (`Apotheken`), wrong for the POI tiles, where every kind of
place is drawn from one tileset and one source-layer by a filter, and each kind
has its own index file next to the tiles (`Bahnhöfe`). The channel is a **record keyed per category** rather than a list,
because several producers write it side by side: `useNearestFeatureCategory`
merges its own key in and takes it out again when it unmounts, so nobody
overwrites a sibling. The mode reads the channel through a ref, so a category
mounting later does not re-register the mode.

### Filtering a category

A category may carry a **`where` predicate**, and only the features it accepts
take part in the ranking. A route declares one as a variant of an existing
category, through that addon's config, so a narrowing never needs a new addon:

```ts
addons: [
  "nearestFeature",
  "nearestFeatureApotheken",
  {
    addon: "nearestFeatureApotheken",
    config: {
      id: "apothekenNotdienst",
      label: "Apotheken mit Notdienst",
      where: ({ heute }) => heute === true,
    },
  },
]
```

Every field of the definition is overridable, `id` included: it is the
category's identity in the channel, so a second declaration of the same addon
needs its own or it replaces the first. The host mounts one instance per
declaration (keyed per kind, see `AddonHost.tsx`); the addon manager switches
the *kind*, so it switches every variant of it at once.

The predicate reads the **property columns of `features.json`**, which the
index carries only for a layer the pipeline was told to write them for
(`FEATURE_INDEX_PROPERTIES=heute,morgen` in the layer's `.env`). They are
columnar and dictionary-encoded on disk and decoded per row only while a
predicate is there to read them, so an unfiltered ranking pays nothing for
them. A property the index does not carry reads as `undefined`, a feature with
no value in a column it does carry reads as `null`.

It filters *before* the top-`count` cut, in the same scan that measures the
distance: the result is the nearest `count` of what passes, not a shortlist
that the filter then thins out. It cannot be done any other way with the current
data, because the names and attributes read off the drawn features (step 5)
come after the cut and only for what is on screen.

"Apotheken mit Notdienst" is therefore a row of the first stage next to
"Apotheken", not a switch inside it: a route declares the narrowings it wants
as categories. A filtered category that finds nothing says whether the index
lacks the columns (`"Feature-Index enthält keine Eigenschaften zum Filtern"`)
or nothing passed.

A row may carry its own icon (`DynamicSearchOption.icon`), which is how a
category's icon reaches the first stage; without one a row shows the mode's
icon. The hits of the second stage pass `icon: null` and show none at all: they
are all the same kind of place, which the stage's title already says, so the
column would be that one icon five times over and the names are short of the
width it takes.

The addon's folder is split along those steps:

| File | |
| --- | --- |
| `NearestFeature.tsx` | the addon: config defaults, the mode's `resolve`, registration |
| `config.ts` | the mode's own config type and every default |
| `categoryChannel.ts` | the category type, the channel and the publishing hook |
| `categories/Apotheken.tsx` | one category: name, icon, layer, label properties |
| `categories/Bahnhoefe.tsx` | the same, for a layer sharing the POI tileset: it names its own index |
| `categories/Krankenhaeuser.tsx` | another POI category, same shape as `Bahnhoefe` |
| `categoryInput.ts` | the `"Apotheken: "` input grammar and the first stage |
| `rankCategory.ts` | the second stage: add layer, rank, drive, fit, build the rows |
| `routeRanking.ts` | routing to the candidates by the chosen mode and ordering them by how long it takes |
| `routeLayer.ts` | the routes on the map: drawing them, the blue one, clicking one |
| `pickHit.ts` | picking a hit by clicking it where the map draws it |
| `mapReady.ts` | waiting for the style to carry the layer, and for `idle` |
| `featureProperties.ts` | reading the hits' names off the drawn features |

## The other half of the pair: „von wo?“

The app's own search says where to go. `originSearch` is the second input that
says where the journey starts, and it is deliberately not part of "In der
Nähe": the same pair is what a routing UI is built from, so the origin is a
channel and an addon of its own, and the nearest-feature mode is just its first
consumer.

```ts
addons: [
  { kind: "nearestFeature", config: { origin } },
  "nearestFeatureApotheken",
  "originSearch",
]
```

The channel, `originLocation`:

```ts
type OriginLocationState = {
  /** the current starting point; null until something publishes one */
  origin: { lat: number; lng: number; label: string } | null;
  /** who wants the origin input on screen right now: key -> why */
  requests: Record<string, string>;
};
```

`requests` is what keeps a second search box out of the way until it is worth
having. A consumer registers its key while it wants an origin
(`useOriginRequest`) and drops it again when it unmounts: "In der Nähe" does so
once it has actually ranked a category, so the input appears with the first
result rather than next to an empty map. `alwaysVisible` overrides that for a
route that wants it from the start. A record rather than a counter, so several
consumers ask side by side.

The input itself is an ordinary `LibFuzzySearch`, so any address the gazetteer
knows can be the starting point, with two differences from the app's own:

- `disableAdditionalModes` (new) keeps it to the built-in gazetteer. Without it
  the origin input would offer the modes addons contributed, "In der Nähe"
  among them, which is the very mode reading what this one publishes.
- it passes its own `onSelection`, so no `SelectionItem` is set: picking a
  starting point sets no gazetteer selection and does not move the map, and the
  view stays where the destination search put it. The hit's coordinates are
  converted to WGS84 by its own crs before they go on the channel.

Its width is `100%` rather than a number of pixels, which is what makes it as
wide as that search on every screen: the bottom-left control column is as wide
as its widest child and aligns them to its **right** edge (`control-styles.ts`),
so a fixed 300px sat indented under a search that spans the whole width of a
phone. `pixelwidth` still overrides it for a route that wants its own.

It also sits apart from that search rather than flush under it: a gap above it,
and a fixed "Von:" label inside the field (`inputPrefix`, a new `LibFuzzySearch`
prop) in front of whatever is typed there, so the input says on its own that it
is where the search starts rather than a second place to go to. With something
in the input the label is drawn over the field and the value and caret are moved
past its measured width; with nothing in it the label goes into the placeholder
text instead, which ant lays out itself, so the two states line up rather than
fight ant's own positioning. The label carries the "Von", so the placeholder is
the current origin's name alone;
`placeholderPrefix` puts something in front of it again for a route that wants
it.

While the input is there it owns the origin, so a consumer reads one value
instead of falling back to a default of its own. It
also carries the origin's marker (`originMarker.ts`), a MapLibre marker of its
own rather than the gazetteer's, added while the input is on screen and moved
with every new starting point, so the point everything measures from is visible.

### Where it starts: the user's own position

The starting point the input publishes on its own is **where the user is**, and
it does not ask the device for that itself: it switches on **the map's own
location mode**, the one behind the mobile locate button, and takes its
position as „Mein Standort“.

That mode used to be a hook each caller ran for itself
(`useLibreMapLocateControl`), which meant a `watchPosition` and a blue dot per
caller, and a button showing as off while another caller had it running. It is
now `LocateContext` in `@carma-mapping/contexts`, rendered by
`LibreContextProvider` with its own map, so the button, `FeatureInfobox`'s
routing and this input share one instance and no app mounts anything:

```ts
const { currentPosition, problem, activate } = useLocate();
activate({ fly: false }); // on, without moving the map
```

- **on demand, not at mount**, so a route where nothing asks for an origin never
  puts a permission prompt in front of the user. "In der Nähe" asks for the
  input when a ranking *starts*, so the prompt lands right after the user picked
  "Apotheken in der Nähe", which is a moment they understand.
- **`fly: false`.** The mode normally flies to the position at zoom 16, which is
  right for the button and wrong here: the ranking fits the map to its hits a
  moment later, and two moves read as the map being yanked about. The flag
  belongs to the activation, not to the mode.
- **the first fix, then held.** The mode keeps watching, but the origin is only
  published while the channel carries none, so "In der Nähe" does not re-rank
  and re-fit every few meters the user walks. Clearing the input is what takes
  a fresh fix.
- **a pin is a place, the dot is you.** While the origin is the user,
  `originMarker` stays off the map, because the location mode already draws them
  there; a picked address gets MapLibre's default pin, the same one the
  gazetteer drops on a selection (`LibreMapSelectionContent`), rather than the
  blue dot it used to draw, which was a second way of reading the same thing.
- **something switched on has to be switchable off**: `LibreMapLocateControl`
  shows on a phone as before, and now also wherever the mode is running,
  whoever started it. The geoportal mounts it whenever the MapLibre map is on;
  it used to mount the Leaflet `RoutedMapLocateControl` there, which drives
  Leaflet's own locate and could not show this mode's state at all.
- **declined or unavailable publishes nothing, and says so.** The channel stays
  empty, the user says where to start rather than being measured from a point
  they never chose, and they are told why: an antd `message.warning` plus
  „Standort unbekannt: Startpunkt suchen“ in the placeholder, which is what is
  still there once the toast has faded. The wording follows what went wrong
  (`LocateProblem`: `denied`, `unavailable`, `unsupported`), because a declined
  permission is the one the user can undo. The browser's own „User denied
  Geolocation“ goes to the console, where nobody is looking. What "In der Nähe"
  does meanwhile is its own `origin` config (Rathaus Wuppertal by default), so a
  ranking still works; it is the input that stays honest about not knowing.
- **`defaultOrigin` opts out**: a route that measures from a fixed point
  configures it, and the device is not asked at all. It has no built-in value
  any more, so leaving it unset is what asks for the own position.

### Waiting for the origin instead of ranking twice

Getting a position takes as long as the permission prompt is on screen, and a
ranking that does not wait for it runs from the fallback first and from the user
a moment later: the map flies to the Rathaus, fits itself around the pharmacies
there, and then does the whole thing again around the user. So the channel also
carries how far the question has got:

```ts
type OriginResolution = "absent" | "pending" | "settled";
```

`absent` is a route without the origin search, where a consumer uses its own
configured origin and waits for nothing. The input reports `pending` from mount
("there will be an origin") and `settled` once it has a position, a configured
origin, or a definitive no. `runRanking` awaits `settled` before it ranks, so
there is one ranking and one map fit. The waiters are released from an effect
rather than by polling, and again when the mode unmounts; a 15s backstop keeps
a search from hanging on an answer that never comes.

### Re-ranking on a new origin

A new starting point re-ranks the category that is on screen, and the mode does
that itself: picking an address in the origin search moves the focus there, so
waiting for the search to ask again would leave the map fitted around the old
point. The mode ranks, which re-fits the map, and only then tells the search.

Telling the search needs a push, because the search pulls: a mode answers
`resolve(input)` and cannot put rows into the dropdown. So a dynamic mode may
now hand the search a subscription:

```ts
/** ask the search to resolve an input again; returns an unsubscribe */
subscribe?: (
  rerun: (options?: { input?: string; open?: boolean }) => void
) => () => void;
```

`LibFuzzySearch` holds it while that mode is active and re-resolves when it is
called. "In der Nähe" passes both options: `input` puts the category's own stage
back into the field, off whatever hit was picked in it, and `open` shows the
result rather than leaving the user to open the dropdown after a pick that
happened in the other input. What was selected before belongs to the old
starting point, so the selection is cleared before the ranking runs. The rows
are already there when the search asks: the mode keeps the run it just did as
pending, and `resolve` takes it instead of ranking the same category twice. The mode object
stays identical (the callback lives in a ref), so nothing re-registers and no
gaz data is refetched. Every run carries the category and the origin it belongs
to, and the mode it was ranked by (`rankingKey`), which is what tells "the same
category from somewhere else, or by bike" apart from "a filter typed behind the
same run".

| File | |
| --- | --- |
| `OriginSearch/originChannel.ts` | the channel, its type, the origin, request and resolution hooks |
| `OriginSearch/OriginSearch.tsx` | the input in its `<Control>`, the location mode, the hit conversion |
| `OriginSearch/originMarker.ts` | the gazetteer's own pin, for an origin that is a picked place |
| `OriginSearch/config.ts` | position, `defaultOrigin`, placeholders, warnings, `alwaysVisible` |
| `contexts/LocateContext.tsx` | the map's one location mode, shared with the locate button |

## „Womit?“: `routeModePicker`

The origin says where from, the app's search where to; the picker says how.
One vertical pill of icon buttons, on foot, wheelchair, bike, car, to the right of those
two inputs and spanning both. The bottom-left column is a stack with no slot
beside it, so the control registers a zero-size anchor at the end of the
column (`bottomleft`, order 30) and hangs the pill off its bottom, past the
column's right edge and growing upward. The end and not the top on purpose:
the layout keys the column's items by index, so an item in front of the search
would remount it and reset its mode. On a phone, where the inputs span the
whole width, the anchor is an ordinary row under "Von:" and the pill lies
horizontal in it. What it produces goes on the `routeMode` channel and nowhere
else:
"In der Nähe" ranks by it today, a routing UI will route by it, and neither
knows about this component.

```ts
addons: [
  "nearestFeature",
  "nearestFeatureApotheken",
  "originSearch",
  "routeModePicker",
]
```

```ts
type RouteModeState = {
  /** how the user travels; "car" until something publishes another */
  mode: "car" | "bike" | "walk" | "wheelchair" | "transit";
  /** who wants the picker on screen right now: key -> why */
  requests: Record<string, string>;
};
```

`requests` works as the origin's does: a consumer asks with
`useRouteModeRequest` while it wants a mode and drops the request when it
unmounts, so a route without anything to route shows no picker; "In der Nähe"
asks the moment a ranking starts, together with the origin. `alwaysVisible`
overrides that. The channel starts at `car` and the picker publishes its
`defaultMode` once on mount, and takes nothing back on unmount: a consumer never
sees the mode flip under a ranking that is running. `modes` narrows what is
offered, for a pedestrian zone or a cycling map; `transit` is typed on the
channel and not offered by default, because nothing can draw or follow a
transit itinerary yet (a consumer routes it as a car trip until then,
`travelModeOf`). `wheelchair` is a walk by MOTIS's `WHEELCHAIR` profile: no
stairs, a slower pace, and no route at all where there is no step-free way.

| File | |
| --- | --- |
| `Routing/routeModeChannel.ts` | the channel, its type, the mode, state and request hooks |
| `Routing/routeMode.ts` | the `RouteMode` type and its narrowing to what the routing lib drives |
| `RouteModePicker/RouteModePicker.tsx` | the pill in its `<Control>` |
| `RouteModePicker/config.ts` | position, `modes`, `defaultMode`, `alwaysVisible` |

## Onto the route: `routing`

The third piece of the pair is what happens once there is a route. `routing`
puts the user on it when asked and keeps them there: the map eases to where
they are on the route, zooms in and turns so the road ahead runs up the
screen, with a little tilt, and then goes along with every position fix until
the destination, turning at each corner. Asked, not automatic: picking a hit
shows its info box as it always did, and a button in that box starts the
navigation. No turn list and no re-routing yet.

Two channels carry it. `activeRoute` is the route in focus:

```ts
type ActiveRouteState = {
  /** the route in focus; null while there is none */
  route: {
    source: string;
    coordinates: [number, number][];
    label?: string;
    /** what it takes, when the producer routed rather than measured */
    durationInSeconds?: number;
    distanceInMeters?: number;
    mode?: "car" | "bike" | "walk" | "wheelchair" | "transit";
  } | null;
};
```

"In der Nähe" publishes the route of the *picked* hit, and only that one.
Clearing the pick, leaving the stage or leaving the mode empties the channel.
A routing search publishes the same channel later, and nothing downstream
changes. Nothing moves the camera on this channel; it only says "there is a
route for this".

`routeNavigation` is the offer to go along it, published by the addon:

```ts
type RouteNavigationState = {
  /** null while no routing addon is mounted */
  navigation: {
    navigating: boolean;
    /** false while the user moved the map by hand during a navigation */
    following: boolean;
    /** what is left to the destination; null while no navigation runs */
    progress: {
      remainingMeters: number;
      remainingSeconds?: number;
      fraction: number;
    } | null;
    start: () => void;
    stop: () => void;
    recenter: () => void;
  } | null;
};
```

The button itself does not go through a channel: the app's info box is the
consumer, and an app must not have to import this library to show it. So the
addon contributes it through the public api, `carma.ui.addInfoBoxAction`, the
way the gazetteer addons contribute their modes; the bridge in portals keeps
the contributed actions, the app's info box renders whatever is there with
`useInfoBoxActions` and `getInfoBoxActionLinks`, and neither side names the
other. The action is registered while a route is in focus and re-registered
under its key when `navigating` flips, which swaps label and colour in place.
`start` does the flight and sets `navigating`, `stop` clears it, and a change
of the route in focus ends it on its own: the user presses the button again
for the next hit. A feature clicked directly on the map has no route in focus
and therefore no button; fetching one from the origin is a later step.

Only a route that starts at the device is offered: the producer marks it
`fromOwnPosition` (the origin search marks its own-position origin `own`, and
"In der Nähe" passes that on), and the button is registered for such a route
alone. A route from a searched address to a hit is something to look at, not
to drive; the camera would follow fixes that are nowhere near it.

`routeNavigation` is what the camera restriction reads (below); the info box
does not.

What the route costs goes into the box the same way, through
`carma.ui.addInfoBoxNote`: a line "12 Min · 4,3 km" with the mode's icon in
front, rendered under the feature's subtitle by the app's info box
(`useInfoBoxNotes`, `getInfoBoxNoteElements`), for as long as the route in
focus carries `durationInSeconds` and `distanceInMeters`. "In der Nähe" puts
the ranking's numbers on `activeRoute` with the line; a producer that only
measured as the crow flies leaves them out and the box shows no note, because
a straight-line distance is not a route summary. The words come from
`@carma-mapping/routing` (`formatRouteSummary`), the same ones the dropdown
rows use, so the row and the box never disagree.

While a navigation runs, that note counts down: "noch 6 Min · 2,1 km", what is
left from where the user is on the route, and the whole route's summary again
once the navigation ends. The meters are measured, the minutes are not: the
routing service gives one duration for the whole route and no per-segment
speeds, so the time left is that duration scaled by the fraction of the route
still ahead. Right at the start and right at the destination, off in between by
however much the route's own speed varies, which is the price of not asking the
service again once a second. The distance is scaled by the same fraction rather
than read off the geometry, so both numbers agree about how far along the user
is and the countdown starts at the number the summary showed.

It counts down whether or not the camera is following: panning the map does not
stop the user moving towards the destination, so a paused navigation counts down
and arrives like any other. It holds its last value while the user is off the
route, where the place on the line means nothing, the same policy the bearing
follows. The numbers also go on `routeNavigation` as `progress`
(`remainingMeters`, `remainingSeconds`, `fraction`), so the next reader does not
recompute them. The note is re-added only when the formatted text changes, so a
fix a second does not re-render the info box a second, or flicker between two
roundings at a red light.

Where the user is comes from the locate context (`useLocate`), the one
position everything on the map shares: the origin search hands that same
position to the ranking as its default starting point, so a driven route
begins where the fixes begin. `start` switches the location mode on with
`activate({ fly: false })`, which also takes the locate button's own
following off if it was on, since from here the routing camera holds the map.

Each fix is snapped onto the route (`routeCameraTarget` with a position):
GPS wanders a few meters sideways, and a tilted camera centred beside the
road shows the road beside the dot. The camera eases to the snapped point
over `followDuration` (1000 ms, about one fix interval) with a linear easing,
so one move runs into the next and the motion reads as one rather than a hop
per second. A fix further than `snapToleranceMeters` (30 m) off the route is
followed as it is, with the last bearing on the route kept: the user has
left the route, and pulling them back onto it would lie. Once fewer than
`arrivalMeters` (15 m) of route are left the user is there: the instruction
card turns into "Ziel erreicht" with the flag and the route's label, the phone
buzzes once long, and after `arrivalCardMs` (4000 ms; 0 ends at once) the
navigation ends with the same eased leave as the button. Fixes coming in
meanwhile are ignored; the button or ✕ during the card end it right away.

While a navigation runs the screen stays on (`wakeLock`, default true;
`useWakeLock` asks again when the tab is visible again, since the browser drops
the lock with it, and does nothing where there is no wake lock), and a turn
right ahead buzzes twice short (`vibrate`, default true; Android only). "Right
ahead" is the turn's "now" stage in `turnStages.ts`, per mode: 40 m by car,
20 m by bike, 10 m on foot. The same table has the "prepare" distances the
voice guidance will use. Each turn buzzes once; a reroute's turns are new ones.

**The arrow on the route.** The locate context draws its marker where
`setDisplayPosition` says while that is set, and at the fix otherwise; the
accuracy circle always stays at the fix. The addon sets it to the snapped
place on the route for every fix on it and glides it there over
`followDuration` with the same linear easing as the camera (`arrowGlide.ts`),
so arrow and camera move as one instead of the arrow hopping beside the road.
Off the route it gives the marker back to the fix: the user really is off.

**Zoom by speed** (`speedZoom.ts`, car and bike; on foot the zoom stays):

| Mode | Bands                                   |
| ---- | --------------------------------------- |
| car  | below 30 km/h 18, below 60 km/h 17, 16 |
| bike | below 20 km/h 18, 17                    |

The speed is the fix's own, or the meters along the route between two fixes
over the time between them, smoothed over a few fixes. A band changes only
5 km/h past its edge, and within 150 m of a turn the view goes back to the
closest band. `speedZoom: false` keeps `zoom`; an object overrides the bands
per mode.

**A weak or lost signal.** No fix for `gpsLossMs` (5000) puts "GPS-Signal
schwach" on the card above the turn, and the arrow and the camera go on along
the route at the last pace for up to `coastMs` (20000), then stop and wait.
The countdown holds meanwhile; it only follows real fixes. A fix less accurate
than `poorAccuracyMeters` (50) shows the same hint and moves nothing, and a run
of them ends in the same coast. The first good fix takes over; off the route,
the reroute rules apply as usual.

**Resume after a reload.** The route being driven and when the navigation
started are kept in the tab's `sessionStorage` (`resumeStorage.ts`), written on
the start and on every reroute, cleared when the navigation ends. On mount a
saved navigation younger than `resumeMaxAgeMs` (2 h) brings up a card at the
bottom (`ResumePrompt`, on the shared `BottomCard`): "Navigation fortsetzen?",
"Verwerfen", "Fortsetzen". Resumed, the saved route is driven directly; with
no route in focus the "focused route changed" rule has nothing to react to,
and another route coming into focus still ends it. `resume: false` switches it
off.

**Detours that come back.** Off the route but closer to it with each of the
last `approachFixes` (3) fixes, the off count is held: a corner cut or a square
crossed is no reason for a new route. After a reroute the route before it is
kept, and fixes on it that are off the new one make it the driven route again,
with no request and no "Route wird neu berechnet".

Left for good, the route is asked for again. A fix counts as off when it is
further from the route than the mode's `meters`, than `snapToleranceMeters`
and than its own accuracy. After `afterFixes` of those in a row (one fix on
the route starts the count over), `fetchRoute` asks the routing service for
the way from the fix to the route's last vertex by the route's mode. Only one
request at a time, and none within `cooldownMs` of the last. The defaults
differ per mode (`DEFAULT_REROUTE`):

| Mode      | `meters` | `afterFixes` | `cooldownMs` |
| --------- | -------- | ------------ | ------------ |
| `walk`    | 30       | 4            | 15000        |
| `wheelchair` | 30    | 4            | 15000        |
| `bike`    | 40       | 3            | 10000        |
| `car`     | 50       | 2            | 8000         |
| `transit` | 50       | 2            | 8000         |

`reroute: false` switches it off, and `reroute: { walk: { meters: 25 } }`
overrides single values. A route without a mode (a measured line) is never
rerouted.

The answer becomes the **driven route**: the navigation's own copy of the
route, the focused one at `start`, replaced per reroute, published as
`routeNavigation.route`. `activeRoute` stays its producer's and is never
written by this addon, so "In der Nähe" knows nothing of a reroute and picking
another hit still ends the navigation. The line, the countdown, the card and
arrival all read the driven route. While the request is out,
`routeNavigation.rerouting` is true: the old line comes off the map and the
card at the bottom shows a spinner and "Route wird neu berechnet…", for at
least `MIN_REROUTING_MS` (1.5 s) so a quick answer does not just flash it. An
answer is dropped (and the old line comes back) when the navigation it
belongs to is over, or when the latest fix is back on the old route.

The user's hand wins. Any move with an `originalEvent` (a drag, a wheel, a
rotate) pauses the following: `navigating` stays true, the camera stays where
they put it, the fixes keep coming in unseen. A button "Zentrieren" appears at
the bottom of the map while paused, its word and nothing else, on the same
white surface the square controls use
(`recenterPosition` `bottomcenter`, `recenterOrder` 10, `recenterLabel`) and
puts the camera back on the position with the long ease; `following` goes
back to true with it. The same shape as the recenter button of any
navigation app, and on the map rather than in the info box because the box
may be closed or scrolled away while the user pans. It is the one piece of
UI the addon renders itself. The navigation only ends with the route button,
arrival, or the route going away.

The bearing looks `lookAheadMeters` (10 m) along the line from the user's
place on it, so the next meters run straight up the screen and a turn shows
as a turn; a longer look-ahead averages the next turn into the bearing and
the road comes out slanted. `zoom` (19, as close in as a navigation app;
the map allows 22. MapLibre zoom, the unit of `easeTo`; the geoportal's URL
hash is in the Leaflet convention and shows one more), `pitch` (30) and
`duration` (1200
ms, the start, recenter and leave ease) are the rest of the config;
everything is optional, so the bare kind `"routing"` works.

While a navigation runs, the map shows one route: the one being driven, drawn
by this addon (`routeLine.ts`), while its producer takes its own lines off (the
ranking hides all its candidates until the navigation ends). The picture
belongs to the addon that owns the navigation, so a second producer of routes
gets it without drawing anything itself, and "only the route we are on" is the
design rather than a filter.

That line is in two colours, split where the user is: gray (`ROUTE_GRAY`) for
what is already driven, blue (`ROUTE_BLUE`) for what is still ahead, at the
width and opacity the picked candidate had, so pressing start changes the
colours behind the user and nothing else. One line rather than two: MapLibre
paints it with a `line-gradient` over `line-progress`, which is why the source
is created with `lineMetrics: true`, and the split is a `step` at
`progress.fraction` because it is a place on the route and not a fade. Moving
it is one paint property per fix, no geometry rebuilt; the fraction is rounded
to a thousandth of the route first, so a standing user does not re-paint the
line once a second. The three colours live in `@carma-mapping/routing`
(`routeColors.ts`), read by the ranking's candidates, this line and the route
options drawer alike.

The geoportal draws the LoD2 buildings at 50 % opacity while `navigating`
(`useLibreLayers`, which reads the channel): over the base map in 2D, in place
of the models' own opacity in 3D. A mesh in 3D stays as it is.

A rotated camera needs the restriction lifted: a restricted camera resets its
bearing to zero, so the rotation would be undone as it is applied. Rather than
have two addons write the one override slot, `cameraRestriction` got a mode
that follows the channel:

```ts
addons: [
  "routing",
  { kind: "cameraRestriction", config: { mode: "unlessNavigating" } },
]
```

Free while navigating, locked again once it ends, which is also what turns the
map back north.

On a phone the map is all the user wants to see while driving, so the addon
asks the host for a map-only view for the duration: `carma.ui.hideControls`
with the navigation's own row (`ROUTING_LAYER_ID`) as the one to keep. The
host's control layout then hides every control, the app's and every addon's
alike (`ControlLayout` `hideControls`), except those registered with
`keepVisible`: the layer bar, which renders only the kept rows, and the
recenter button, which marks itself. Hidden, not unmounted, so the search
keeps its mode and the ranking its routes. The geoportal drops its navbar and
the info box with them; what remains is the map, the navigation row at the top
(countdown as readout, ✕ as the way out) and the recenter button while the
follow is paused. The remover on the effect's cleanup puts everything back,
whether the navigation ended or the addon was switched off under it. `mapOnly` picks when: `"mobile"` (default, phones and
tablets by user agent), `"always"`, `"never"`. Not zen mode: that belongs to
the user, has its own exit, and would have to be restored around the
navigation; and not a store the app syncs from `routeNavigation`, so the next
addon with a map-only moment asks the same way.

| File                      | |
| ------------------------- | --- |
| `Routing/Routing.tsx`     | the addon: reads the route and the fixes, publishes the offer, drives the camera |
| `Routing/RecenterControl.tsx` | the "Zentrieren" button shown while the follow is paused |
| `Routing/routeChannel.ts` | both channels, their types and hooks |
| `Routing/routeLine.ts`    | the driven route on the map, gray behind the user and blue ahead |
| `Routing/routeCamera.ts`  | a position snapped onto the route, its look-ahead bearing, meters behind and ahead |
| `Routing/turnStages.ts`   | how close a turn is: "prepare" and "now" distances per mode |
| `Routing/useTurnVibration.ts` | the buzz at a turn's "now" stage and on arrival |
| `Routing/arrowGlide.ts`   | the arrow along the route: glide per fix, coast without one |
| `Routing/speedZoom.ts`    | the zoom bands per mode, with hysteresis |
| `Routing/resumeStorage.ts` | the navigation in `sessionStorage`, for a resume after a reload |
| `Routing/ResumePrompt.tsx` | "Navigation fortsetzen?" after a reload |
| `Routing/useWakeLock.ts`  | keeps the screen on while navigating |
| `Routing/config.ts`       | `RoutingConfig` and its defaults |

### Faking the device: `locationSimulator`

The routes only exist around Wuppertal, and whoever tests the navigation
mostly is not there. `locationSimulator` pretends to be the device: the
locate context asks a geolocation slot (`setGeolocationSource` in
`@carma-mapping/contexts`, the device by default, the same one-slot shape as
the camera restriction override), and this addon puts a pretend receiver
into it while mounted. The locate button, the origin search and the routing
camera keep reading `currentPosition` and cannot tell.

While no navigation runs the pretend user stands at `position` (default the
Wuppertal main station), so "In der Nähe" ranks from there and a route starts
there. When `routeNavigation` says `navigating`, the receiver drives along
the driven route (`routeNavigation.route`, so a reroute is driven from its
start too) at `speedMetersPerSecond` (8, about 30 km/h), one fix per
`intervalMs` (1000), each scattered by up to `jitterMeters` (2) the way a real
receiver's are; the routing addon sees its own route's fixes come in and ends
the navigation on arrival, after which the user is back home for the next
search. Time is real, so a slow tab makes the fixes sparser, not the car
slower.

Dev only: the component does nothing outside a dev build, so the entry on the
`#/addons` route never fakes a position in a deployment. `Ctrl+Alt+A` switches
it off to test against the real device; the location mode has to be switched
off and on for the context to ask the device again.

To test rerouting the pretend user can leave the route:

- **"Abweichen"** in the ribbon (`detour`) turns 90° right and goes straight
  on at the same pace, off every road. Pressed again, it turns again. After the
  mode's `afterFixes` past its `meters` the navigation reroutes, and the
  receiver drives the new route. The slider puts the user back on the route.
- **Alt + click** on the map puts the pretend user there (`place` on the
  `locationSimulation` channel does the same for other addons). It becomes
  their spot between drives, so the next "In der Nähe" search starts from
  there; during a drive they stand there at once and the navigation reroutes
  from it. The click is caught on the map container while it goes down, so it
  does not also pick a feature.

- **Signal** in the ribbon (`setSignal`), four presets
  (`signalPresets.ts`), for the weak-signal handling, the hold while
  approaching and the reroute thresholds:

  | Preset   | Scatter | Accuracy | Extras                                   |
  | -------- | ------- | -------- | ---------------------------------------- |
  | gut      | 2 m     | 5 m      | (`jitterMeters`, `accuracyMeters`)        |
  | mittel   | 8 m     | 15 m     | now and then a fix at 60 m accuracy       |
  | schlecht | 20 m    | 30 m     | jumps, a sideways drift of 25 m for ~10 s |
  | Tunnel   | 2 m     | 5 m      | no fixes for 20 s, then back to "gut"     |

  `signal` in the config is the preset to start with, `signalPresets`
  overrides values per preset.

Real tracks can be recorded and replayed (`gpsTrack.ts`):

- **Record**: "Aufnehmen" in the ribbon's track row hands the real device
  through (the simulator stays the source; the locate context does not have
  to start over) and keeps every fix: place, accuracy, speed, heading, time.
  While it runs the drive controls give way to "Aufnahme · n Punkte" with
  "Speichern", which downloads the track as GeoJSON (a LineString with the fix
  data in `properties.fixes`), and "Verwerfen". A navigation that ends while
  recording saves it, since the ribbon goes with it. Recording on a phone
  needs the dev server over HTTPS (`DEV_HTTPS=1`).
- **Replay**: a loaded track is played back in place of the drive while a
  navigation runs: each fix as recorded, at its own time from the start, no
  added scatter and no signal preset. Pause and the speed factor apply; the
  slider seeks in the track's time; a reroute does not restart it. Between
  navigations the pretend user stands at the track's start.
- **Load**: "Laden" in the ribbon, "Track laden…" in the test routes
  dropdown (which then routes from the track's first fix to its last by the
  current mode, so the replay runs along a matching route), or
  `replayTrackUrl` in the config for a fixture kept with the app. A plain
  LineString without fix data replays at one fix a second.

A new route being driven (a reroute, or a switch back onto the route before
it) is picked up at the point nearest to the pretend user when that is within
100 m, and from its start otherwise.

The navigation's row follows it: its ribbon holds the simulator's controls and
nothing else, so while no simulation is published (`useLocationSimulation()`
is null, i.e. outside a dev build) the row carries the countdown as a plain
readout and opens no ribbon.

| File                                    | |
| --------------------------------------- | --- |
| `LocationSimulator/LocationSimulator.tsx` | the addon: owns the slot, stands or drives on the navigation channel |
| `LocationSimulator/fakeDevice.ts`       | the pretend receiver: `stand`, `drive`, `detour`, and the three `Geolocation` calls |
| `LocationSimulator/config.ts`           | `LocationSimulatorConfig` and its defaults |
| `LocationSimulator/signalPresets.ts`    | the signal presets and the receiver that applies them |
| `LocationSimulator/gpsTrack.ts`         | recorded tracks: the format, reading, writing, downloading |

### Fixed test routes: `routeScenarios`

"In der Nähe" gives whatever is nearest, which is no way to test stairs, a
motorway or the same turn twice. `routeScenarios` (dev only, like the
simulator) puts a flask button into the top right control column; its dropdown
lists routes made for a set of features (`DEFAULT_SCENARIOS`, from
`docs/navigation-improvements-plan.md`; `scenarios` in the config replaces
them). Picking one:

1. puts the scenario's mode on `routeMode`, so the picker shows it and a
   reroute asks by it;
2. puts the pretend user at its start (`place` on `locationSimulation`);
3. asks the routing service for the line live, so it always has today's steps;
4. publishes it on `activeRoute` (`source: "routeScenarios"`,
   `fromOwnPosition: true`, the scenario's name as label).

There is no picked feature and so no info box with the route button. The
preview (below) draws the line, fits the map and offers "Starten".

| Scenario         | Mode | What to look at                                                |
| ---------------- | ---- | -------------------------------------------------------------- |
| Treppen Südstadt | walk | stairs in the card ("Treppe nehmen", distance right after the fold fix) |
| Rollstuhl Südstadt | wheelchair | same ends as the one above: no stairs, a longer way |
| Kurz zu Fuß      | walk | arrival, arrival time; a full run in about a minute at 4×      |
| Nordbahntrasse   | bike | a long straight countdown, bike reroute thresholds             |
| A 46 nach Haan   | car  | city then motorway, a long run, arrival time                   |
| Ölberg Kurven    | car  | the "dann" line on short stretches between turns               |

The scripted scenarios (detours, weak GPS) come with the phases they test.

### A route to any point: `routeToPoint`

A long press on the map (500 ms, `longPressMs`; a right-click with a mouse)
opens a popup at that point with "Route hierher". Pressing it routes from the
locate context's position (the simulator's while it stands in) to the point by
the mode on `routeMode`, and publishes it on `activeRoute`
(`source: "routeToPoint"`, `fromOwnPosition: true`). With the location mode
off it is switched on without moving the map, and the route is asked for with
the first fix. While the route is up the mode picker is requested; a new mode
asks for the route again from where the user is by then.

The press is caught on the map container while it goes down: a press that
moves is a pan, a second finger a pinch, and the click that ends a long press
never reaches the map, so it neither picks the feature under it nor closes the
popup again. Not while a navigation runs.

### The preview: `RoutePreview`

Both addons above publish routes that have no info box. `RoutePreview` (not a
kind, a component they render with their `source`) does what the box and the
ranking's lines do for a picked hit: draws the route on its own source
(`previewLine.ts`, hidden while a navigation runs, which draws its own), fits
the map around it once, and shows a card at the bottom: mode icon, label,
"12 Min · 1,3 km · an 14:32", "Starten" (calls `routeNavigation.start`) and a
✕ that drops the route. While the route is on its way the card says so, and
says it when none was found. On a phone (below `sm`) the
bottom-left column with the search and the mode picker spans the map, so the
card is that column's last row instead of floating over it.

Several producers now write `activeRoute`, so none of them clears it blindly:
`useReleaseActiveRoute()(source)` empties the channel only when that source's
route is in it. "In der Nähe" releases its own route that way, so a re-rank
does not wipe a test route.

## Guidelines

- One component per addon kind, in its own file (or folder) in `src/addons`,
  named after the kind and without an `Addon` suffix.
- Addon components must render `null` or self-contained UI; they must not
  assume anything about the surrounding layout.
- Register api-based extensions (gazetteer modes, layers, ...) in `useEffect`
  and return the remover as the cleanup, so route switches cleanly undo them.
