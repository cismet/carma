import { useEffect } from "react";

import { registerApiFunctions } from "@carma-api";

import type { AddonComponentProps } from "../../lib/registry";
import { createDataLayerFunctions } from "./data-layer-functions";

/**
 * Lets code and an AI put layers of their own on the map while it runs, see
 * `data-layers-api.ts`. Headless.
 */
export const DataLayersApi = ({
  carma,
  store,
}: AddonComponentProps<"dataLayersApi">) => {
  useEffect(
    () => registerApiFunctions(createDataLayerFunctions({ carma, store })),
    [carma, store]
  );
  return null;
};
