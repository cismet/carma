import { describe, expect, it } from "vitest";

import { exposesCarmaGlobal } from "./useDeployment";

describe("exposesCarmaGlobal", () => {
  it.each([
    "localhost",
    "127.0.0.1",
    "carma-dev-deployments.github.io",
    "carma-pr-deployments.github.io",
  ])("is on in a build served from %s", (hostname) => {
    expect(exposesCarmaGlobal(false, hostname)).toBe(true);
  });

  it.each(["digital-twin-wuppertal-live.github.io", "geoportal.example.org"])(
    "is off in a build served from %s",
    (hostname) => {
      expect(exposesCarmaGlobal(false, hostname)).toBe(false);
    }
  );

  it("is on on a dev server, whatever its host name", () => {
    expect(exposesCarmaGlobal(true, "geoportal.example.org")).toBe(true);
  });
});
