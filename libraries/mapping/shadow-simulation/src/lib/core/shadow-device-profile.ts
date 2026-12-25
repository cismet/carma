import type { ShadowTerrainOptions } from "../contracts/shadow-simulation";
import {
  SHADOW_BUFFER_FORMAT,
  SHADOW_BUFFER_LAYOUT,
  type ShadowRenderQualityOptions,
} from "./shadow-types";

export type ShadowDeviceEnvironment = Readonly<{
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  mobile?: boolean;
}>;

export const readShadowDeviceEnvironment = (): ShadowDeviceEnvironment => {
  if (typeof navigator === "undefined")
    return { userAgent: "", platform: "", maxTouchPoints: 0 };
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    mobile: (navigator as Navigator & { userAgentData?: { mobile?: boolean } })
      .userAgentData?.mobile,
  };
};

export const SHADOW_DEVICE_CLASS = {
  PHONE: "phone",
  TABLET: "tablet",
  DESKTOP: "desktop",
} as const;

export type ShadowDeviceClass =
  (typeof SHADOW_DEVICE_CLASS)[keyof typeof SHADOW_DEVICE_CLASS];

// Device class is a conservative admission policy, not a measurement of free RAM.
export const resolveShadowDeviceClass = (
  environment = readShadowDeviceEnvironment()
): ShadowDeviceClass => {
  if (
    /iPhone|iPod|Android.*Mobile/i.test(environment.userAgent) ||
    environment.mobile
  )
    return SHADOW_DEVICE_CLASS.PHONE;
  if (
    /iPad|Android/i.test(environment.userAgent) ||
    (environment.platform === "MacIntel" && environment.maxTouchPoints > 1)
  )
    return SHADOW_DEVICE_CLASS.TABLET;
  return SHADOW_DEVICE_CLASS.DESKTOP;
};

export const usesMobileShadowBaseline = () =>
  resolveShadowDeviceClass() !== SHADOW_DEVICE_CLASS.DESKTOP;
export const MOBILE_MESH_CACHE_BYTES = 96 * 1024 ** 2;
// A 128-segment piece retains about 2.5 MB, so the 32 MiB grant held twelve
// and refused every refinement: the cut stayed at the level-9 base, metres
// below the buildings. 64 segments retain about a quarter of that.
const MOBILE_TERRAIN_MESH_SEGMENTS = 64;
// Phones keep two pieces in flight. On tablets each piece needs about 185 ms
// of worker time (decode, flat and globe projection, edges); two workers were
// saturated and six pieces in flight left more workers waiting. Six workers
// with twelve pieces in flight brought the correct ground about a third
// sooner; twenty-four pieces in flight were slower again.
const PHONE_TERRAIN_REQUEST_CONCURRENCY = 2;
const TABLET_TERRAIN_REQUEST_CONCURRENCY = 12;
const TABLET_TERRAIN_MINIMUM_WORKERS = 6;
// A 64-segment piece retains 0.6 to 0.7 MB plus about 0.1 MB of edge shell,
// so 48 pieces need 36 to 38 MiB. On an iPad 32 MiB refused the edges of the
// full cut and the level-9 base stayed for good, the shadow detached from
// the Toelleturm. Tablets get room for the whole 48-piece cut.
const PHONE_TERRAIN_MESH_BYTES = 32 * 1024 ** 2;
const TABLET_TERRAIN_MESH_BYTES = 48 * 1024 ** 2;
// Every piece costs the same worker time wherever it lies. Mobile devices stop
// refining the far ground a third earlier; the near pieces are chosen first.
// On phones 48 pieces also overflowed the 32 MiB grant when their edges were
// joined, and the level-9 base stayed; 32 pieces retain about 23 MiB.
const MOBILE_TERRAIN_SELECTION_TILES = 32;

// Decision: ../../../three/README.md#mobile-shadow-baseline
// Bound both resident geometry and in-flight builds; a texture-size cap alone
// does not constrain the CPU/GPU terrain working set.
export const constrainMobileShadowTerrain = (
  terrain: ShadowTerrainOptions | undefined,
  mobile = usesMobileShadowBaseline(),
  deviceClass = resolveShadowDeviceClass()
): ShadowTerrainOptions | undefined => {
  if (!terrain || !mobile) return terrain;
  const tablet = deviceClass === SHADOW_DEVICE_CLASS.TABLET;
  const requestConcurrency = tablet
    ? TABLET_TERRAIN_REQUEST_CONCURRENCY
    : PHONE_TERRAIN_REQUEST_CONCURRENCY;
  const meshBytes = tablet
    ? TABLET_TERRAIN_MESH_BYTES
    : PHONE_TERRAIN_MESH_BYTES;
  return {
    ...terrain,
    meshSegments: Math.min(
      terrain.meshSegments ?? terrain.tileSize,
      MOBILE_TERRAIN_MESH_SEGMENTS
    ),
    maximumMeshSegments: Math.min(
      terrain.maximumMeshSegments ?? MOBILE_TERRAIN_MESH_SEGMENTS,
      MOBILE_TERRAIN_MESH_SEGMENTS
    ),
    maxSelectionTiles: Math.min(
      terrain.maxSelectionTiles ?? MOBILE_TERRAIN_SELECTION_TILES,
      MOBILE_TERRAIN_SELECTION_TILES
    ),
    maxCachedMeshes: Math.min(terrain.maxCachedMeshes ?? 64, 64),
    maxCachedMeshBytes: Math.min(
      terrain.maxCachedMeshBytes ?? meshBytes,
      meshBytes
    ),
    maxCacheBytes: Math.min(
      terrain.maxCacheBytes ?? 16 * 1024 ** 2,
      16 * 1024 ** 2
    ),
    requestConcurrency: Math.min(
      terrain.requestConcurrency ?? requestConcurrency,
      requestConcurrency
    ),
    ...(tablet && {
      minimumWorkerConcurrency:
        terrain.minimumWorkerConcurrency ?? TABLET_TERRAIN_MINIMUM_WORKERS,
    }),
  };
};

export const constrainMobileShadowRendering = (
  options: ShadowRenderQualityOptions,
  mobile = usesMobileShadowBaseline()
): ShadowRenderQualityOptions =>
  mobile
    ? {
        ...options,
        shadowAdaptiveQuality: true,
        shadowBufferLayout: SHADOW_BUFFER_LAYOUT.MONO,
        shadowBufferFormat: SHADOW_BUFFER_FORMAT.SDR_8,
        shadowMsaaSamples: 0,
      }
    : options;
