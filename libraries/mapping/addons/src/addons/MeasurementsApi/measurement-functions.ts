import type { Feature, Position } from "geojson";
import type { Store } from "redux";

import {
  defineApiFunction,
  type ApiFunction,
  type carma as carmaApi,
} from "@carma-api";
import {
  addMeasurements,
  measurementHostReady,
  type UseMeasurementsResult,
} from "@carma-mapping/measurements";

import { hostSlice, isRecord, setUiMode, uiModeOf } from "../../lib/host-state";
import { waitUntil } from "../../lib/wait-until";
import {
  measurementsApi,
  type DrawnMeasurement,
  type MeasurementGeometry,
  type MeasurementsReport,
} from "./measurements-api";

/**
 * The code behind `measurements-api.ts`: what the user drew in measurement
 * mode (terra-draw, kept by the `MeasurementsProvider`), what is saved under
 * "Meine Messungen" (the host's `measurements` slice), and drawing or deleting
 * one as if the user had. Geometry only: lengths and areas are up to the
 * caller.
 */

/** the measurement host mounts with the mode and then loads the stored set */
const HOST_PATIENCE_MS = 10_000;
/** the provider publishes the new snapshot with its next render */
const READ_BACK_MS = 2_000;
const FIT_PADDING_PX = 80;
/** how far a single measured point is shown, Leaflet scale */
const POINT_ZOOM = 18;

/** terra-draw's mode names for the geometries it measures */
const TERRA_DRAW_MODE = {
  LineString: "linestring",
  Polygon: "polygon",
  Point: "point",
} as const;

type MeasurementDeps = {
  carma: typeof carmaApi;
  store: Store;
  /** the provider's current state; null where the page has none */
  measurements: () => UseMeasurementsResult | null;
};

const isMeasurementGeometry = (
  geometry: unknown
): geometry is MeasurementGeometry =>
  isRecord(geometry) &&
  (geometry["type"] === "LineString" ||
    geometry["type"] === "Polygon" ||
    geometry["type"] === "Point");

const toMeasurement = (feature: Feature): DrawnMeasurement[] => {
  if (feature.id === undefined || !isMeasurementGeometry(feature.geometry)) {
    return [];
  }
  const title: unknown = feature.properties?.["title"];
  return [
    {
      id: String(feature.id),
      title: typeof title === "string" ? title : null,
      geometry: feature.geometry,
    },
  ];
};

/** the geometries of a saved measurement's inline style, labels left out */
const savedGeometries = (vectorStyle: unknown) => {
  if (typeof vectorStyle !== "string") {
    return [];
  }
  let style: unknown;
  try {
    style = JSON.parse(vectorStyle);
  } catch {
    return [];
  }
  const sources = isRecord(style) ? style["sources"] : undefined;
  if (!isRecord(sources)) {
    return [];
  }
  const geometries: MeasurementGeometry[] = [];
  for (const source of Object.values(sources)) {
    const data = isRecord(source) ? source["data"] : undefined;
    const features = isRecord(data) ? data["features"] : undefined;
    if (!Array.isArray(features)) {
      continue;
    }
    for (const feature of features as unknown[]) {
      if (!isRecord(feature)) {
        continue;
      }
      const properties = feature["properties"];
      if (isRecord(properties) && properties["kind"] === "label") {
        continue;
      }
      if (isMeasurementGeometry(feature["geometry"])) {
        geometries.push(feature["geometry"]);
      }
    }
  }
  return geometries;
};

const savedOf = (carma: typeof carmaApi, store: Store) => {
  const items = hostSlice(store, "measurements")?.["measurements"];
  if (!Array.isArray(items)) {
    return [];
  }
  return (items as unknown[]).flatMap((item) => {
    if (!isRecord(item) || typeof item["id"] !== "string") {
      return [];
    }
    const id = item["id"];
    return [
      {
        id,
        title: typeof item["title"] === "string" ? item["title"] : id,
        onMap: carma.mapping2D.hasLayer(id),
        geometries: savedGeometries(item["vectorStyle"]),
      },
    ];
  });
};

const reportMeasurements = ({
  carma,
  store,
  measurements,
}: MeasurementDeps): MeasurementsReport => {
  const live = measurements();
  return {
    drawn: live ? live.features.flatMap(toMeasurement) : [],
    saved: savedOf(carma, store),
    selectedId: live?.selectedId ?? null,
  };
};

/**
 * switches to measurement mode and waits until the host has its drawings;
 * when it does not start, the page goes back to the mode it was in
 */
const measurementModeReady = async (store: Store) => {
  const previous = uiModeOf(store);
  setUiMode(store, "measurement");
  const isReady = await waitUntil(measurementHostReady, {
    patienceMs: HOST_PATIENCE_MS,
  });
  if (isReady) {
    return;
  }
  if (previous !== null && previous !== "measurement") {
    setUiMode(store, previous);
  }
  throw new Error(
    "the measurement mode did not start; it only runs on the 2D map"
  );
};

/** terra-draw refuses coordinates finer than its precision */
const roundPosition = (position: Position): Position =>
  position.map((value) => Math.round(value * 1e8) / 1e8);

const rounded = (geometry: MeasurementGeometry): MeasurementGeometry => {
  switch (geometry.type) {
    case "Point":
      return {
        type: "Point",
        coordinates: roundPosition(geometry.coordinates),
      };
    case "LineString":
      return {
        type: "LineString",
        coordinates: geometry.coordinates.map(roundPosition),
      };
    case "Polygon":
      return {
        type: "Polygon",
        coordinates: geometry.coordinates.map((ring) =>
          ring.map(roundPosition)
        ),
      };
  }
};

const positionsOf = (geometry: MeasurementGeometry): Position[] => {
  switch (geometry.type) {
    case "Point":
      return [geometry.coordinates];
    case "LineString":
      return geometry.coordinates;
    case "Polygon":
      return geometry.coordinates.flat();
  }
};

const fitTo = (carma: typeof carmaApi, geometry: MeasurementGeometry) => {
  if (geometry.type === "Point") {
    const [lng, lat] = geometry.coordinates;
    if (lng !== undefined && lat !== undefined) {
      carma.mapping2D.flyTo(lat, lng, POINT_ZOOM);
    }
    return;
  }
  const positions = positionsOf(geometry);
  const lngs = positions.map(([lng]) => lng ?? 0);
  const lats = positions.map(([, lat]) => lat ?? 0);
  carma.mapping2D.fitBounds(
    Math.min(...lngs),
    Math.min(...lats),
    Math.max(...lngs),
    Math.max(...lats),
    FIT_PADDING_PX
  );
};

const addMeasurement = async (
  { carma, store, measurements }: MeasurementDeps,
  {
    geometry: wanted,
    title: wantedTitle,
    fit,
  }: { geometry: MeasurementGeometry; title?: string; fit: boolean }
) => {
  if (!measurements()) {
    throw new Error("this page has no measurements");
  }
  await measurementModeReady(store);
  const geometry = rounded(wanted);
  const id = crypto.randomUUID();
  const feature: Feature = {
    type: "Feature",
    id,
    geometry,
    properties: {
      mode: TERRA_DRAW_MODE[geometry.type],
      ...(wantedTitle !== undefined && { title: wantedTitle }),
    },
  };
  const result = addMeasurements([feature], { publish: true });
  if (!result) {
    throw new Error("the measurement mode closed before the drawing landed");
  }
  const [refused] = result.rejected;
  if (refused || !result.added.includes(id)) {
    throw new Error(
      `the page refused the measurement: ${refused?.reason ?? "unknown reason"}`
    );
  }
  if (fit) {
    fitTo(carma, geometry);
    await carma.mapping2D.whenStill();
  }
  // the title the host gave it arrives with the provider's next render
  const titleOf = (): string | null => {
    const drawn = measurements()?.features.find(
      (candidate) => String(candidate.id) === id
    );
    const title: unknown = drawn?.properties?.["title"];
    return typeof title === "string" ? title : null;
  };
  await waitUntil(() => titleOf() !== null, { patienceMs: READ_BACK_MS });
  return { id, title: titleOf() };
};

const removeMeasurements = async (
  { store, measurements }: MeasurementDeps,
  { titles, all }: { titles: string[]; all: boolean }
) => {
  const before = measurements();
  if (!before) {
    throw new Error("this page has no measurements");
  }
  const targets = all
    ? before.features
    : before.features.filter((feature) => {
        const title: unknown = feature.properties?.["title"];
        return titles.some(
          (wanted) => wanted === String(feature.id) || wanted === title
        );
      });
  if (!all && targets.length < titles.length) {
    const known = before.features
      .map((feature) => {
        const title: unknown = feature.properties?.["title"];
        return typeof title === "string" ? title : String(feature.id);
      })
      .join(", ");
    throw new Error(
      `not every measurement was found; the drawn ones are: ${known || "none"}`
    );
  }
  if (targets.length === 0) {
    return { removed: 0 };
  }
  // deleting goes through the host, which only runs in measurement mode
  await measurementModeReady(store);
  const live = measurements();
  if (!live) {
    throw new Error("the measurements went away while the mode started");
  }
  // the drawings may have changed during the wait: delete and count only
  // those still there
  const present = new Set(live.features.map((feature) => String(feature.id)));
  const remaining = targets.filter((feature) =>
    present.has(String(feature.id))
  );
  if (all) {
    live.clearAll();
    return { removed: present.size };
  }
  for (const feature of remaining) {
    live.deleteById(String(feature.id));
  }
  return { removed: remaining.length };
};

export const createMeasurementFunctions = (
  deps: MeasurementDeps
): ApiFunction[] => {
  const isAvailable = () => deps.measurements() !== null;
  return [
    defineApiFunction({
      ...measurementsApi.list,
      isAvailable,
      run: () => reportMeasurements(deps),
    }),
    defineApiFunction({
      ...measurementsApi.add,
      isAvailable,
      run: ({ geometry, title, fit }) =>
        addMeasurement(deps, { geometry, title, fit }),
    }),
    defineApiFunction({
      ...measurementsApi.remove,
      isAvailable,
      run: (input) => removeMeasurements(deps, input),
    }),
  ] satisfies ApiFunction[];
};
