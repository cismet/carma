import { describe, expect, it, vi } from "vitest";
import type maplibregl from "maplibre-gl";

import {
  flyLibreCameraTo3D,
  readLibreCameraPosition3D,
} from "./libre-camera-3d";

const fakeMap = (camera: {
  lng: number;
  lat: number;
  altitude: number;
  bearing: number;
  pitch: number;
  roll: number;
}) => {
  const options = { center: [0, 0], zoom: 18 };
  const map = {
    transform: {
      getCameraLngLat: () => ({ lng: camera.lng, lat: camera.lat }),
      getCameraAltitude: () => camera.altitude,
    },
    getBearing: () => camera.bearing,
    getPitch: () => camera.pitch,
    getRoll: () => camera.roll,
    calculateCameraOptionsFromCameraLngLatAltRotation: vi.fn(() => options),
    flyTo: vi.fn(),
  };
  return { map, mapLike: map as unknown as maplibregl.Map, options };
};

describe("readLibreCameraPosition3D", () => {
  it("answers in Cesium's angles: heading in [0, 360), pitch -90 straight down", () => {
    const { mapLike } = fakeMap({
      lng: 7.2,
      lat: 51.25,
      altitude: 552,
      bearing: -45,
      pitch: 60,
      roll: 0,
    });
    const position = readLibreCameraPosition3D(mapLike);
    expect(position.lon).toBe(7.2);
    expect(position.lat).toBe(51.25);
    expect(position.height).toBe(552);
    expect(position.heading).toBeCloseTo(315);
    expect(position.pitch).toBeCloseTo(-30);
    expect(position.roll).toBe(0);
  });

  it("reads a top-down camera as pitch -90", () => {
    const { mapLike } = fakeMap({
      lng: 7.2,
      lat: 51.25,
      altitude: 600,
      bearing: 0,
      pitch: 0,
      roll: 0,
    });
    expect(readLibreCameraPosition3D(mapLike).pitch).toBeCloseTo(-90);
  });
});

describe("flyLibreCameraTo3D", () => {
  it("flies the eye to the point north up, looking straight down", () => {
    const { map, mapLike, options } = fakeMap({
      lng: 7.2,
      lat: 51.25,
      altitude: 552,
      bearing: 30,
      pitch: 60,
      roll: 0,
    });
    flyLibreCameraTo3D(mapLike, 7.21, 51.27, 600);
    expect(
      map.calculateCameraOptionsFromCameraLngLatAltRotation
    ).toHaveBeenCalledWith([7.21, 51.27], 600, 0, 0, 0);
    expect(map.flyTo).toHaveBeenCalledWith(options);
  });

  it("keeps the current height when none is given", () => {
    const { map, mapLike } = fakeMap({
      lng: 7.2,
      lat: 51.25,
      altitude: 552,
      bearing: 0,
      pitch: 60,
      roll: 0,
    });
    flyLibreCameraTo3D(mapLike, 7.21, 51.27);
    expect(
      map.calculateCameraOptionsFromCameraLngLatAltRotation
    ).toHaveBeenCalledWith([7.21, 51.27], 552, 0, 0, 0);
  });
});
