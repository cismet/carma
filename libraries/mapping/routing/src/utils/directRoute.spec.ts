import { beforeEach, describe, expect, it, vi } from "vitest";

import { planRoute } from "../services/motisService";
import { fetchRoute } from "./directRoute";

vi.mock("../services/motisService", () => ({
  planRoute: vi.fn(async () => ({ data: { direct: [] } })),
}));

const from = { lat: 51.2547, lng: 7.1494 };
const to = { lat: 51.25, lng: 7.158 };

describe("fetchRoute", () => {
  beforeEach(() => vi.mocked(planRoute).mockClear());

  it("asks for a wheelchair route as a walk by the wheelchair profile", async () => {
    await fetchRoute({ from, to, mode: "wheelchair" });
    expect(planRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        directModes: ["WALK"],
        pedestrianProfile: "WHEELCHAIR",
      })
    );
  });

  it("leaves the profile to the service on foot", async () => {
    await fetchRoute({ from, to, mode: "walk" });
    expect(vi.mocked(planRoute).mock.calls[0][0].pedestrianProfile).toBe(
      undefined
    );
  });
});
