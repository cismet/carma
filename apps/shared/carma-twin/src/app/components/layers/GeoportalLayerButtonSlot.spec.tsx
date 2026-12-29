import { type ComponentProps, type PropsWithChildren } from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SELECTED_LAYER_INDEX } from "@carma-appframeworks/portals";
import {
  AddonStateSetterContext,
  AddonStateValueContext,
} from "@carma-mapping/contexts";

import mappingReducer, { setLayers } from "../../store/slices/mapping";
import { SHADOW_SIMULATION_LAYER_ID } from "../../hooks/useShadowSimulationLayerButton";
import uiReducer, { setUIShowLayerHideButtons } from "../../store/slices/ui";
import GeoportalLayerButtonSlot from "./GeoportalLayerButtonSlot";
import type GeoportalLayerButton from "./GeoportalLayerButton";

const useAnnotationsRuntimeMock = vi.hoisted(() => vi.fn());
const useShadowCompletionPendingMock = vi.hoisted(() => vi.fn(() => false));
const exportAllAnnotationsGeoJsonMock = vi.hoisted(() => vi.fn());
const flyToAnnotationIdsMock = vi.hoisted(() => vi.fn());
const setSelectedAnnotationIdMock = vi.hoisted(() => vi.fn());
const annotationEntryRolesMock = vi.hoisted(() => ({
  AUTHORING: "authoring",
  EXTERNAL: "external",
}));

vi.mock("@carma-mapping/annotations/runtime", async (importOriginal) => ({
  // the app config pulls the 3D measurement addon in, which needs the rest
  ...(await importOriginal<
    typeof import("@carma-mapping/annotations/runtime")
  >()),
  ANNOTATION_ENTRY_ROLES: annotationEntryRolesMock,
  ANNOTATION_DELETE_CONFIRMATION_SOURCES: {
    UI: "ui",
  },
  ANNOTATIONS_RUNTIME_GEOJSON_FORMAT_ID: "carma-3d-annotations-geojson",
  ANNOTATIONS_RUNTIME_GEOJSON_FORMAT_VERSION: 1,
  flyToAnnotationIds: flyToAnnotationIdsMock,
  selectAuthoringAnnotationEntries: ({
    annotationEntries,
  }: {
    annotationEntries: Array<{ annotationRole?: string }>;
  }) =>
    annotationEntries.filter(
      (annotationEntry) =>
        annotationEntry.annotationRole !== annotationEntryRolesMock.EXTERNAL
    ),
  resolveAnnotationsRuntimePersistenceFromGeoJson: (value: unknown) => {
    const candidate = value as {
      metadata?: {
        carmaConf?: {
          annotationsRuntimePersistence?: unknown;
        };
      };
      features?: Array<{
        properties?: {
          carmaConf?: {
            annotationRuntime?: {
              annotation?: unknown;
              nodes?: unknown[];
              linkedNodeGroups?: unknown[];
              edges?: unknown[];
            };
          };
        };
      }>;
    };
    const metadataPersistence =
      candidate.metadata?.carmaConf?.annotationsRuntimePersistence;
    if (metadataPersistence) {
      return metadataPersistence;
    }

    const annotationRuntime =
      candidate.features?.[0]?.properties?.carmaConf?.annotationRuntime;
    if (!annotationRuntime?.annotation) {
      return null;
    }

    return {
      formatId: "annotations-runtime-persistence",
      version: 1,
      tables: {
        annotationEntries: [annotationRuntime.annotation],
        nodes: annotationRuntime.nodes ?? [],
        linkedNodeGroups: annotationRuntime.linkedNodeGroups ?? [],
        edges: annotationRuntime.edges ?? [],
      },
      settings: {
        elevationReferenceAnnotationId: null,
        lastActiveToolType: null,
        nextShortLabelCounterByToolType: {},
      },
    };
  },
  useAnnotationsRuntime: () => useAnnotationsRuntimeMock(),
}));

vi.mock("@carma-commons/measurements", () => ({
  useMapMeasurementsContext: () => ({
    shapes: [],
    clearAllShapes: vi.fn(),
  }),
}));

vi.mock("../../hooks/useShadowCompletionPending", () => ({
  useShadowCompletionPending: useShadowCompletionPendingMock,
}));

vi.mock("./GeoportalLayerButton", () => ({
  default: ({
    actionSlot,
    closeButton,
    iconSlot,
    title,
  }: ComponentProps<typeof GeoportalLayerButton>) => (
    <div>
      {iconSlot}
      <span>{title}</span>
      {actionSlot}
      {closeButton && (
        <button
          type="button"
          aria-label={`close:${closeButton.icon.iconName}`}
          onClick={closeButton.onClick}
        />
      )}
    </div>
  ),
}));

vi.mock("./AdhocModelLayerbarControls", () => ({
  AdhocModelFlyToLayerbarAction: () => (
    <button type="button">Adhoc fly-to</button>
  ),
}));

const createTestStore = () =>
  configureStore({
    reducer: {
      mapping: mappingReducer,
      ui: uiReducer,
    },
  });

const createWrapper =
  (store = createTestStore()) =>
  ({ children }: PropsWithChildren) =>
    <Provider store={store}>{children}</Provider>;

describe("GeoportalLayerButtonSlot", () => {
  beforeEach(() => {
    useAnnotationsRuntimeMock.mockReset();
    useShadowCompletionPendingMock.mockReset();
    useShadowCompletionPendingMock.mockReturnValue(false);
    exportAllAnnotationsGeoJsonMock.mockReset();
    flyToAnnotationIdsMock.mockReset();
    setSelectedAnnotationIdMock.mockReset();
    useAnnotationsRuntimeMock.mockReturnValue({
      annotationEntries: [{ id: "annotation-1" }],
      appendAnnotationsRuntimePersistenceState: vi.fn(),
      exportAllAnnotationsGeoJson: exportAllAnnotationsGeoJsonMock,
      flyToAllAnnotations: vi.fn(),
      nodes: [],
      removeExternalAnnotationsByCollection: vi.fn(),
      removeAnnotationsByIds: vi.fn(),
      engine: null,
      setSelectedAnnotationId: setSelectedAnnotationIdMock,
    });
  });

  it("keeps saved measurement object layers external in the layerbar", () => {
    render(
      <GeoportalLayerButtonSlot
        id="measurement-3d-abc"
        index={0}
        title="Gespeicherte Messung"
        layer={{
          id: "measurement-3d-abc",
          title: "Gespeicherte Messung",
          type: "object",
          visible: true,
          layerType: "vector",
          props: {
            style: {},
          },
          other: {
            serviceName: "measurements",
          },
        }}
      />,
      { wrapper: createWrapper() }
    );

    expect(screen.getByText("Adhoc fly-to")).toBeTruthy();
  });

  it("renders saved 3D measurements from the annotation runtime payload", () => {
    const appendAnnotationsRuntimePersistenceState = vi.fn();
    const removeExternalAnnotationsByCollection = vi.fn();
    useAnnotationsRuntimeMock.mockReturnValue({
      annotationEntries: [
        {
          id: "measurement-3d-abc:distance-1",
          annotationRole: annotationEntryRolesMock.EXTERNAL,
          readOnly: true,
          externalCollection: {
            type: "saved-measurement",
            id: "measurement-3d-abc",
          },
        },
      ],
      appendAnnotationsRuntimePersistenceState,
      exportAllAnnotationsGeoJson: exportAllAnnotationsGeoJsonMock,
      flyToAllAnnotations: vi.fn(),
      nodes: [],
      removeExternalAnnotationsByCollection,
      removeAnnotationsByIds: vi.fn(),
      engine: null,
      setSelectedAnnotationId: setSelectedAnnotationIdMock,
    });

    render(
      <GeoportalLayerButtonSlot
        id="measurement-3d-abc"
        index={0}
        title="Gespeicherte 3D-Messung"
        layer={{
          id: "measurement-3d-abc",
          title: "Gespeicherte 3D-Messung",
          type: "object",
          visible: true,
          layerType: "vector",
          props: {
            style: {
              metadata: {
                carmaConf: {
                  annotationsGeoJson: {
                    type: "FeatureCollection",
                    features: [],
                    metadata: {
                      carmaConf: {
                        formatId: "carma-3d-annotations-geojson",
                        formatVersion: 1,
                        source: "geoportal-cesium-annotations",
                        annotationsRuntimePersistence: {
                          formatId: "annotations-runtime-persistence",
                          version: 1,
                          tables: {
                            annotationEntries: [
                              {
                                id: "distance-1",
                                toolType: "distance",
                                nodeIds: ["node-1", "node-2"],
                                edgeIds: ["edge-1"],
                              },
                            ],
                            nodes: [],
                            linkedNodeGroups: [],
                            edges: [],
                          },
                          settings: {
                            elevationReferenceAnnotationId: null,
                            lastActiveToolType: null,
                            nextShortLabelCounterByToolType: {},
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          other: {
            serviceName: "measurements",
          },
        }}
      />,
      { wrapper: createWrapper() }
    );

    expect(screen.queryByText("Adhoc fly-to")).toBeNull();
    // Registration ownership lives in the annotation provider; the layerbar
    // button only reads the already-registered external entries.
    expect(appendAnnotationsRuntimePersistenceState).not.toHaveBeenCalled();
    expect(removeExternalAnnotationsByCollection).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Objekt fokussieren" }));

    expect(setSelectedAnnotationIdMock).toHaveBeenCalledWith(
      "measurement-3d-abc:distance-1"
    );
    expect(flyToAnnotationIdsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        annotationIds: ["measurement-3d-abc:distance-1"],
      })
    );
  });

  it("detects saved 3D measurements from feature properties after metadata-only loss", () => {
    const appendAnnotationsRuntimePersistenceState = vi.fn();
    useAnnotationsRuntimeMock.mockReturnValue({
      annotationEntries: [
        {
          id: "measurement-3d-abc:distance-1",
          annotationRole: annotationEntryRolesMock.EXTERNAL,
          readOnly: true,
          externalCollection: {
            type: "saved-measurement",
            id: "measurement-3d-abc",
          },
        },
      ],
      appendAnnotationsRuntimePersistenceState,
      exportAllAnnotationsGeoJson: exportAllAnnotationsGeoJsonMock,
      flyToAllAnnotations: vi.fn(),
      nodes: [],
      removeExternalAnnotationsByCollection: vi.fn(),
      removeAnnotationsByIds: vi.fn(),
      engine: null,
      setSelectedAnnotationId: setSelectedAnnotationIdMock,
    });

    render(
      <GeoportalLayerButtonSlot
        id="measurement-3d-abc"
        index={0}
        title="Gespeicherte 3D-Messung"
        layer={{
          id: "measurement-3d-abc",
          title: "Gespeicherte 3D-Messung",
          type: "object",
          visible: true,
          layerType: "vector",
          props: {
            style: {
              sources: {
                adhoc: {
                  type: "geojson",
                  data: {
                    type: "FeatureCollection",
                    features: [
                      {
                        type: "Feature",
                        id: "distance-1",
                        geometry: {
                          type: "LineString",
                          coordinates: [
                            [7, 51, 100],
                            [7.1, 51.1, 130],
                          ],
                        },
                        properties: {
                          carmaConf: {
                            annotationRuntime: {
                              formatId: "carma-3d-annotation-runtime-feature",
                              formatVersion: 1,
                              annotation: {
                                id: "distance-1",
                                toolType: "distance",
                                nodeIds: ["node-1", "node-2"],
                                edgeIds: ["edge-1"],
                              },
                              nodes: [
                                {
                                  id: "node-1",
                                  coordinate: {
                                    longitude: 7,
                                    latitude: 51,
                                    altitude: 100,
                                  },
                                },
                                {
                                  id: "node-2",
                                  coordinate: {
                                    longitude: 7.1,
                                    latitude: 51.1,
                                    altitude: 130,
                                  },
                                },
                              ],
                              linkedNodeGroups: [],
                              edges: [
                                {
                                  id: "edge-1",
                                  startNodeId: "node-1",
                                  endNodeId: "node-2",
                                },
                              ],
                            },
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
          other: {
            serviceName: "measurements",
          },
        }}
      />,
      { wrapper: createWrapper() }
    );

    expect(screen.queryByText("Adhoc fly-to")).toBeNull();
    // Detection from feature properties keeps the saved-measurement button
    // variant; registration itself stays with the annotation provider.
    expect(appendAnnotationsRuntimePersistenceState).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Objekt fokussieren" }));

    expect(setSelectedAnnotationIdMock).toHaveBeenCalledWith(
      "measurement-3d-abc:distance-1"
    );
    expect(flyToAnnotationIdsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        annotationIds: ["measurement-3d-abc:distance-1"],
      })
    );
  });

  it("keeps the fly-to action for non-measurement object layers", () => {
    render(
      <GeoportalLayerButtonSlot
        id="adhoc-object"
        index={0}
        title="Adhoc Objekt"
        layer={{
          id: "adhoc-object",
          title: "Adhoc Objekt",
          type: "object",
          visible: true,
          layerType: "vector",
          props: {
            style: {},
          },
          other: {
            serviceName: "favoriteObjects",
          },
        }}
      />,
      { wrapper: createWrapper() }
    );

    expect(screen.getByText("Adhoc fly-to")).toBeTruthy();
  });

  it("opens the sun panel from the shadow row's readout and leaves the info view to the title", () => {
    const store = createTestStore();
    const addonState = {
      shadowSimulation: { enabled: true, isAnimating: false },
      shadowDate: {
        year: 2026,
        dayOfYear: 333,
        minutes: 720,
        timeZone: "Europe/Berlin",
      },
    };
    const Wrapper = createWrapper(store);
    render(
      <AddonStateSetterContext.Provider value={vi.fn()}>
        <AddonStateValueContext.Provider value={addonState}>
          <GeoportalLayerButtonSlot
            id={SHADOW_SIMULATION_LAYER_ID}
            index={0}
            title="Schatten"
            layer={{
              id: SHADOW_SIMULATION_LAYER_ID,
              title: "Schatten",
              type: "object",
              visible: true,
            }}
          />
        </AddonStateValueContext.Provider>
      </AddonStateSetterContext.Provider>,
      { wrapper: Wrapper }
    );

    const readout = screen.getByRole("button", { name: "29. Nov. · 12:00" });
    expect(readout.getAttribute("aria-expanded")).toBe("false");
    expect(readout.title).toBe("Sonnenstand einstellen");

    fireEvent.click(readout);
    let mapping = store.getState().mapping;
    expect(mapping.activeInteractionLayerID).toBe(SHADOW_SIMULATION_LAYER_ID);
    expect(mapping.activeInteractionButtonID).toBe("shadow-tools");
    expect(mapping.selectedLayerIndex).toBe(SELECTED_LAYER_INDEX.NO_SELECTION);
    expect(readout.getAttribute("aria-expanded")).toBe("true");
    expect(readout.title).toBe("Sonnenstand ausblenden");

    fireEvent.click(readout);
    mapping = store.getState().mapping;
    expect(mapping.activeInteractionLayerID).toBeNull();
    expect(mapping.activeInteractionButtonID).toBeNull();
  });
  it("turns the shadow row's close button into the eye while Shift is held", () => {
    const store = createTestStore();
    const shadowDate = {
      year: 2026,
      dayOfYear: 333,
      minutes: 720,
      timeZone: "Europe/Berlin",
    };
    const layerFor = (visible: boolean) => ({
      id: SHADOW_SIMULATION_LAYER_ID,
      title: "Schatten",
      type: "object" as const,
      visible,
    });
    store.dispatch(setLayers([layerFor(true)]));
    // the row's visibility has to change before the shadows go off, or the
    // shadow hook takes the still visible row for switched off and removes it
    const visibleWhenShadowsSwitched: boolean[] = [];
    const setAddonState = vi.fn(() => {
      visibleWhenShadowsSwitched.push(
        store.getState().mapping.layers[0].visible
      );
    });
    const renderShadowRow = (visible: boolean) => (
      <AddonStateSetterContext.Provider value={setAddonState}>
        <AddonStateValueContext.Provider
          value={{
            shadowSimulation: { enabled: visible, isAnimating: false },
            shadowDate,
          }}
        >
          <GeoportalLayerButtonSlot
            id={SHADOW_SIMULATION_LAYER_ID}
            index={0}
            title="Schatten"
            layer={layerFor(visible)}
          />
        </AddonStateValueContext.Provider>
      </AddonStateSetterContext.Provider>
    );
    const { rerender } = render(renderShadowRow(true), {
      wrapper: createWrapper(store),
    });

    expect(screen.getByRole("button", { name: "close:xmark" })).toBeTruthy();

    act(() => {
      store.dispatch(setUIShowLayerHideButtons(true));
    });
    fireEvent.click(screen.getByRole("button", { name: "close:eye" }));
    expect(store.getState().mapping.layers).toHaveLength(1);
    expect(store.getState().mapping.layers[0].visible).toBe(false);
    expect(setAddonState).toHaveBeenLastCalledWith("shadowSimulation", {
      enabled: false,
      isAnimating: false,
    });
    expect(visibleWhenShadowsSwitched).toEqual([false]);

    rerender(renderShadowRow(false));
    fireEvent.click(screen.getByRole("button", { name: "close:eye-slash" }));
    expect(store.getState().mapping.layers[0].visible).toBe(true);
    expect(setAddonState).toHaveBeenLastCalledWith("shadowSimulation", {
      enabled: true,
      isAnimating: false,
    });
    expect(visibleWhenShadowsSwitched).toEqual([false, true]);
  });

  it("shows a spinner in place of the sun while the shadow is still being completed", () => {
    const renderShadowRow = (shadowSimulation: {
      enabled: boolean;
      isAnimating: boolean;
    }) => {
      const addonState = {
        shadowSimulation,
        shadowDate: {
          year: 2026,
          dayOfYear: 333,
          minutes: 720,
          timeZone: "Europe/Berlin",
        },
      };
      return render(
        <AddonStateSetterContext.Provider value={vi.fn()}>
          <AddonStateValueContext.Provider value={addonState}>
            <GeoportalLayerButtonSlot
              id={SHADOW_SIMULATION_LAYER_ID}
              index={0}
              title="Schatten"
              layer={{
                id: SHADOW_SIMULATION_LAYER_ID,
                title: "Schatten",
                type: "object",
                visible: true,
              }}
            />
          </AddonStateValueContext.Provider>
        </AddonStateSetterContext.Provider>,
        { wrapper: createWrapper() }
      );
    };

    const quiet = renderShadowRow({ enabled: true, isAnimating: false });
    expect(screen.queryByRole("status")).toBeNull();
    expect(useShadowCompletionPendingMock).toHaveBeenLastCalledWith(null, true);
    quiet.unmount();

    useShadowCompletionPendingMock.mockReturnValue(true);
    const pending = renderShadowRow({ enabled: true, isAnimating: false });
    expect(
      screen.getByRole("status", {
        name: "Schatten werden noch vervollständigt",
      })
    ).toBeTruthy();
    pending.unmount();

    // an animated sun changes the shadow on purpose, so the row says nothing
    renderShadowRow({ enabled: true, isAnimating: true });
    expect(useShadowCompletionPendingMock).toHaveBeenLastCalledWith(
      null,
      false
    );
  });
});
