import type { CoreApiCalls } from "@carma-api";
import type { CarmaPage } from "@carma-commons/e2e";
import { expect } from "@playwright/test";

type MapPosition = { lat: number; lng: number; zoom: number };

/**
 * Waits until the map has come to rest at a position. Four decimals are about
 * ten metres, the accuracy a flight has to end with.
 */
export const expectMapAt = (
  twin: CarmaPage<CoreApiCalls>,
  { lat, lng, zoom }: MapPosition
) =>
  expect(async () => {
    const position = await twin.call("mapping2D.getPosition");
    expect(position?.lat).toBeCloseTo(lat, 4);
    expect(position?.lng).toBeCloseTo(lng, 4);
    expect(position?.zoom).toBeCloseTo(zoom, 1);
  }).toPass({ timeout: 10_000 });
