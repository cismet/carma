# Addon UI

Where an addon's UI is allowed to land in a carma map app, what each surface
looks like, and the code that puts it there. [`README.md`](./README.md) covers
the addon system itself (kinds, config, registry, state channels); this file
covers only what the user sees.

Read this instead of collecting screenshots. Every surface below exists in the
geoportal today and names the file it is implemented in.

## The six surfaces

```
┌──────────────────────────────────────────────────────────────────────────┐
│  app header                                    Karte | Luftbild |  ☰     │
├──────────────────────────────────────────────────────────────────────────┤
│ ┌───┐        ┌────┐ ┌──────────────┐ ┌─────────────────────┐             │
│ │ + │        │ 🗺 │ │ 🟫 Ortho 2024│ │ 🕐 Starkregen T50 …│  ← 2. layer │
│ │ − │        └────┘ └──────────────┘ └─────────────────────┘     bar row │
│ ├───┤                                                                    │
│ │ ⌂ │       ┌──────────────────────────────────────────────┐             │
│ │ i │       │  ‹ 00h 45m ›   ▬▬▬▬▬▬●▬▬▬▬▬▬▬▬▬▬   ▶   ⌄     │ ← 3. inter│
│ │ 📏│       │  ─────────────────────────────────────────── │    action  │
│ │ 🕐│ ←1.   │  WIEDERGABE            DARSTELLUNG           │    view    │
│ │ 🧩│ control│  [1×][2×][4×]         Deckkraft ▬▬●▬  85%   │   (ribbon) │
│ └───┘ column└──────────────────────────────────────────────┘             │
│                                                                          │
│                          4. map overlays (compare panes, spyglass, …)    │
└──────────────────────────────────────────────────────────────────────────┘
```

| # | Surface           | What belongs there                                   | Mounted by                        |
| - | ----------------- | ---------------------------------------------------- | --------------------------------- |
| 1 | Control column    | one on/off switch per addon, nothing stateful         | `<Control>` inside the addon      |
| 2 | Layer bar row     | that the addon is running, its title, its live value  | the host app, from a `Layer`      |
| 3 | Interaction view  | the panel the row opens: settings, transport, tools   | the host's `INTERACTION_COMPONENTS` |
| 4 | Map overlays      | full-bleed UI over or instead of the map, no settings | the addon                         |
| 5 | App header        | one on/off switch for a mode of the whole app         | `<AppHeaderControl>` inside the addon |
| 6 | Info box          | text on the selected thing, icon links, what to do next | the host app, from the addon's channel |

These six are the only places an addon's UI may land. A panel with settings, a slider or a status readout in a `<Control>` corner (bottom-left under the gazetteer, top-right) is none of them, even though `Control` places it there without complaint: stateful UI goes into the interaction view (3), and a `<Control>` holds nothing but the on/off button of surface 1. A few older panels still sit in corners (`OriginSearch` bottom-left; `ShowScenes`' panel, `VisibleFeatureStatsPanel` and `VectorHighlightDebugPanel` top-right). They predate this rule and are not models to copy.

An addon uses as few of them as it can. `libreTerrain` is surface 1 alone.
`timeSlider` uses 1, 2 and 3. `comparing` uses all four. An engine a layer launches (`flowField`, `timeSlider` from a style, `trafficAnimation`) uses 2 and 3 on that layer's own button, see "Engines a layer launches" below.

### 1. Control column

A square button in the map's control column. Its only job is on and off; it
carries no value and opens no menu.

```tsx
<Control position="topleft" order={85}>
  <Tooltip title={isOn ? "… ausschalten" : "… einschalten"} placement="right">
    <ControlButtonStyler onClick={toggle} dataTestId="time-slider-control">
      <FontAwesomeIcon icon={faClock} style={isOn ? { color: "#1677ff" } : undefined} />
    </ControlButtonStyler>
  </Tooltip>
</Control>
```

`Control` registers its children with the layout rather than rendering them in
place, so the addon does not have to know where the column is. Order values are
first come, first served; the geoportal's are:

| Order | Button                       |
| ----- | ---------------------------- |
| 60    | measurement                  |
| 70    | highlighting (`Auswahl`)     |
| 75    | comparison (`Vergleich`)     |
| 80    | terrain                      |
| 82    | oblique viewer (`Schrägluftbilder`) |
| 83    | flood (`Hochwasser`)         |
| 85    | time series (`Zeitreihe`)    |
| 90    | addon manager (puzzle piece) |

**Colour says one thing, and it is not "running".** An addon that also brings a
layer bar row already announces itself there, so the blue (`#1677ff`) is spent
on whether the row's panel is open; black otherwise. An addon with no row (the
terrain toggle) has nothing else to say it is on, so there blue does mean on.
Pick one of the two and keep the row's icon and this button on the same rule.

Tooltip on the right, and it says what the click will do, not what the state is.

**`Control` re-registers its children on every render**, so a component rendered
inside one must not hold local `useState` it wants to survive a pan. Put that
state in an addon-state channel.

### 2. Layer bar row

The pill in the horizontal bar over the map, next to the layers. It exists
exactly while the addon is running, and its ✕ ends the addon rather than hiding
a layer.

```
┌──────────────────────────────────────────────┐
│ 🕐  Starkregen T50 │ 00h 45m   ▶   ✕         │
└──┬────┬───────────┬─────────┬───┬────────────┘
   │    │           │         │   └─ remove, drawn by the host
   │    │           │         └───── action button (play/pause)
   │    │           └─────────────── live readout, opens the ribbon
   │    └─────────────────────────── title, opens the ribbon
   └──────────────────────────────── icon from `iconMap`
```

The addon describes the row as a `Layer` and hands it to the app; the app owns
the list it goes into.

```ts
export const TIME_SLIDER_LAYER: Layer = {
  id: "__timeSlider__",          // double underscore: not a real map layer
  title: "Zeitreihe",            // overwritten from the addon's state
  type: "object",
  icon: "timeSeries",            // key in libraries/mapping/components/.../iconMapping.ts
  iconColor: "#000000",          // blue only while the ribbon is open, see below
  visible: true,
  pinned: "last",                // synthetic rows sit at the end of the bar
  skipSelection: true,           // clicking it must not open a feature info view
  rowClickInteractionId: TIME_SLIDER_TOOLS_INTERACTION_ID,
};
```

| Field                   | Why it is set that way                                        |
| ----------------------- | -------------------------------------------------------------- |
| `id`                    | `__name__`, so it can never collide with a service's layer id  |
| `icon`                  | a key in the shared `iconMap`; add one there rather than an url |
| `pinned: "last"`        | keeps the tool rows behind the map content                      |
| `skipSelection: true`   | the row is a tool, so it has no feature info                    |
| `rowClickInteractionId` | which panel a click on the title opens                          |
| `iconColor`             | black; blue only while the row's panel is open                   |
| `interactionButtons`    | the readout and the actions, left of the ✕                      |

`interactionButtons[].icon` is a `ReactNode`, not an icon name, so a live
readout is just a `<span>`:

```tsx
{
  id: TIME_SLIDER_TOOLS_INTERACTION_ID, // same id as rowClickInteractionId, so
  icon: <span className="tabular-nums">{label}</span>, // it lights up with the
  tooltip: "Zeitreihe einstellen",                     // panel and closes it
}
```

A button with `onClick` acts at once and opens nothing; a button without one
toggles the panel registered under its `id`.

**A row with an info view.** A row the user also reads about keeps `skipSelection` off and sets no `rowClickInteractionId`: a click on its title opens the layer info view as on any layer, and only its readout opens the ribbon. Both can be open at the same time; the info view has no visual tie to the row, the ribbon has (`InteractionView.tsx`). The shadows are the example: their readout "29. Nov. · 12:00" opens `ShadowInteractionPanel` (`SHADOW_TOOLS_INTERACTION_ID`), the title opens the info view, where Intensität takes the place of Transparenz. The shadow texture row and a style that launches the texture follow the same rules. Code: `ShadowSimulationLayerButton` in the geoportal's `GeoportalLayerButtonSlot.tsx`, `src/addons/ShadowSimulation/ShadowInteractionPanel.tsx`.

**Keeping the row alive is a hook, in two halves.** The library half says when
the row should exist and what is in it; the app half does the dispatching, since
libraries must not import redux:

```ts
// library: src/addons/TimeSlider/timeslider-layer-row.tsx
useTimeSliderLayerRow({ hasRow, onAdd, onRemove, onUpdate });

// app: apps/shared/carma-twin/src/app/hooks/useTimeSliderLayerButton.tsx
useTimeSliderLayerRow({
  hasRow: layers.some((layer) => layer.id === TIME_SLIDER_LAYER_ID),
  panelOpen: activeInteractionLayerID === TIME_SLIDER_LAYER_ID &&
             activeInteractionButtonID === TIME_SLIDER_TOOLS_INTERACTION_ID,
  onAdd: (layer) => { dispatch(appendLayer(layer)); /* and open the panel */ },
  onUpdate: (layer) => dispatch(updateLayer(layer)),
  onRemove: (id) => { dispatch(removeLayer(id)); /* and close the panel */ },
});
```

The app hook is called once in `LayerWrapper`. Four rules the library half has
to keep, all three existing rows get them wrong-proof the same way:

- the row's ✕ has to switch the addon off (`isOn && !hasRow && wasRow`), because
  the user closing the pill means "stop", not "hide"
- a row that comes back from storage brings its addon back with it: the addon
  restores itself from its `localStorage` mirror (README, "Workflow tools"), so
  the row and the running tool agree after a reload. Only a row whose stored
  state says off is stale and gets removed
- the host keeps a **snapshot** of the `Layer`, so a changed readout must be
  handed over again through `onUpdate`
- guard against asking twice before the host's state catches up (`requestedRef`)

Whether the panel is open is the **app's** fact, not the library's, so it is
passed in and mirrored into the channel from there. That is what lets the
control-column button, which is nowhere near the layer bar, colour itself by it.

### Engines a layer launches

A style can carry an engine in its `metadata.carmaConf.tools` (a flow field, a time series, the traffic). `getLayerLaunchedAddons` (`src/lib/layer-launched-addons.ts`) starts it for as long as the layer is in the stack. Such an engine belongs to its layer, so it gets no pill of its own:

- the row hook still builds a `Layer`, with `permanent: true`; the host's app half hands it to `useLauncherCarriedControls` (`apps/shared/carma-twin/src/app/hooks/useLauncherCarriedControls.ts`), which puts the row's `interactionButtons` on the launching layer's button instead of adding a pill
- the launching layer's ✕ ends the engine and its eye hides it, so the engine needs neither a ✕ rule nor an eye of its own
- the readout on that button opens the ribbon exactly as a row's readout does, and the ribbon is registered in `src/lib/interaction-components.ts` like any other
- there is no "UI elsewhere" fallback: an engine that has no layer bar to sit on (the projection window `#/outlet` mounts none) runs without UI, and whoever steers it there writes its channel (the remote does)

`trafficAnimation` is the smallest complete example: `src/addons/TrafficAnimation/traffic-layer-row.tsx`, `TrafficPanel.tsx` and the geoportal's `useTrafficAnimationLayerButton`. The flow field and the time series use the same hook next to their own rows, because a workflow card can also switch them in without a layer.

### 3. Interaction view (the ribbon)

The panel under the layer bar, opened from the row. This is where everything
adjustable lives.

```
┌────────────────────────────────────────────────────────────────────────┐
│ ‹  00h 45m  ›   ▬▬▬▬▬▬▬●▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬   ▶   ⌄              │  header row
├────────────────────────────────────────────────────────────────────────┤  (always)
│ Zeitschritte geladen: 18 von 24                    ↺ Zurücksetzen      │  status line
│                                                                        │
│ WIEDERGABE                        DARSTELLUNG                          │  section grid
│ [ 1× ][ 2× ][ 4× ]                Deckkraft ▬▬▬▬●▬▬  85%               │  (expanded)
└────────────────────────────────────────────────────────────────────────┘
```

**Collapsed is the default and is a complete UI on its own.** A preconfigured
addon ships collapsed and never has to grow: the header row carries the thing
the user came for. The chevron and everything under it is for the settings that
would otherwise need a dialog. Do not put anything in the expanded pane that the
addon cannot run without.

Header row, left to right: the value with its steppers, the primary control
stretching to fill, the transport, then the chevron. Nothing else.

**No title and no icon in the header.** The row the ribbon hangs off is directly
above it and already says which addon this is; repeating that costs the width
the primary control wants. A second row of buttons in the header means the addon
is doing two jobs and wants two rows in the layer bar.

Expanded pane: a status line with a reset on the right, then a two-column grid
of sections with uppercase headings. Sections are named after what the user is
changing (`Wiedergabe`, `Darstellung`, `Datum`, `Uhrzeit`), never after the
implementation.

The panel component takes no props worth having: it reads the addon-state
channel, the same one the row reads.

```tsx
// library
export const TimeSliderInteractionPanel = () => <TimeSliderPanel />;

// src/lib/interaction-components.ts, merged into the host's own map
export const ADDON_INTERACTION_COMPONENTS = {
  [TIME_SLIDER_TOOLS_INTERACTION_ID]: TimeSliderInteractionPanel,
};
```

Unlike surface 1, the interaction view keeps the component mounted across pans,
so purely visual state (whether the pane is expanded) may be local `useState`.
Anything the row or the map layer also needs goes in the channel.

### 4. Map overlays

Full-bleed UI: the comparison's panes, the spyglass, a legend. No shared rules beyond not colliding with the three surfaces above; see `src/addons/comparing/stage/`. Not a place for settings: anything the user adjusts belongs in the interaction view.
### 5. App header

A button in the app header, for an addon that switches the whole app into a mode (the Schrägluftbild viewer: `obliqueViewer`, config `showHeaderControl`). Like the control column it holds an on/off switch and nothing else. The addon renders `<AppHeaderControl order={…}>` with the button as its child; the host app renders `<AppHeaderControls />` once where its header has room (geoportal: `TopNavbar.tsx`, between the help button and the background switcher). The registry sits in `AddonProvider` (`@carma-mapping/contexts`, `AddonHeaderSlotContext.tsx`), so an app without the outlet shows nothing and loses nothing else.

### 6. Info box

For a thing the addon put on the map and the user selected: a vehicle, a wind volume, a site plan. Text and icon links only, settings stay in the ribbon. Step by step hints and errors about that thing go here too, not into toasts. The addon writes the selection into its channel, and an app hook turns it into the selected feature and deselects it when the box shows something else (`useVehicleAnimationInfoBox`, `useFlowFieldInfoBox`, `useSitePlanInfoBox`). "Teilen" sends the selected feature along: private texts stay in the channel, as the site plan's do.

## Visual tokens

Copy these rather than inventing neighbours for them.

| Thing                | Value                                                                         |
| -------------------- | ----------------------------------------------------------------------------- |
| accent (panel open)  | `#1677ff`; the resting colour of an icon is black                               |
| panel card           | `bg-white rounded-[10px] shadow-lg px-4 py-2`                                   |
| panel width          | `w-[100vw] sm:w-[86vw] sm:max-w-[680px] md:max-w-[760px]`                       |
| body text            | `text-sm text-gray-700`                                                        |
| section heading      | `text-xs font-medium uppercase tracking-wide text-gray-500`                     |
| numbers              | `tabular-nums`, always, so a value does not jitter while it counts             |
| icon button          | `h-8 w-8 rounded-full hover:bg-black/5`, icon only, `aria-label` mandatory     |
| segmented control    | `inline-flex rounded-lg bg-gray-100 p-1 gap-1`, active child `bg-white shadow-sm` |
| divider (horizontal) | `h-7 w-px bg-gray-200`                                                          |
| row separator        | `border-t border-solid border-gray-200 pt-2`                                    |

Wording: German, sentence case, and a tooltip says what the click does
(`Animation anhalten`), not what the state is (`Animation läuft`). Units go in
the readout, not in the label.

## Where the state goes

| Lives in                    | When                                                                |
| --------------------------- | ------------------------------------------------------------------- |
| local `useState`            | only the panel cares, and only while it is open (expanded, hover)   |
| addon-state channel         | two or more of the surfaces read it                                 |
| `localStorage` via the channel | it should survive a reload, as the comparison's layout does; mandatory for everything a workflow launches (README, "Workflow tools") |
| the app's redux store       | never from a library; the app dispatches, the library calls back    |

The time slider is the worked example: `isOn`, the position, the labels, the
play state, the speed and the opacity all sit in the `timeSeries` channel,
because the control button, the row, the ribbon and the map layer are four
components in three different subtrees, and each of them reads or writes at
least two of those fields.

## Checklist for a new addon UI

1. Can it be one control-column button? Then stop there.
2. Does a layer launch it? Then its row goes on that layer's button (`permanent: true`, `useLauncherCarriedControls`), see "Engines a layer launches".
3. Does the user need to see that it is running, or a live value? Add the layer
   bar row, with the two-half hook.
4. Does it have settings? Add the ribbon, collapsed, with the header row
   carrying the primary control. Never a panel in a `<Control>` corner.
5. Put the shared state in a channel and declare it in `AddonStateMap` plus the
   registry entry's `provides`.
6. Add the row's icon to `libraries/mapping/components/src/lib/components/iconMapping.ts` (not needed when the row only ever rides on a launching layer's button, which shows that layer's icon).
7. Register the panel in `src/lib/interaction-components.ts`.
8. Call the app-side row hook once, in the host's `LayerWrapper`.
9. `npx tsc --noEmit -p libraries/mapping/addons/tsconfig.lib.json` and the same
   for the host app.

## Reference implementations

| Addon           | Surfaces | Files                                                        |
| --------------- | -------- | ------------------------------------------------------------ |
| `timeSlider`    | 1, 2, 3  | `src/addons/TimeSlider/` (canonical; smallest complete set)  |
| `comparing`     | 1-4      | `src/addons/comparing/`                                      |
| `vectorHighlight` | 1-3    | `src/addons/VectorHighlight/`                                |
| `trafficAnimation` | 2, 3 on its layer's button | `src/addons/TrafficAnimation/` (smallest layer-launched set) |
| `libreTerrain`  | 1        | `src/addons/LibreTerrain.tsx`                                |
| `obliqueViewer` | 1-4      | `src/addons/ObliqueViewer/` (preview overlay in the map wrapper) |
