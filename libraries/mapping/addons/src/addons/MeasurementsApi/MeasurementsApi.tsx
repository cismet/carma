import { useEffect, useRef } from "react";

import { registerApiFunctions } from "@carma-api";
import { useOptionalMeasurements } from "@carma-mapping/measurements";

import type { AddonComponentProps } from "../../lib/registry";
import { createMeasurementFunctions } from "./measurement-functions";

/**
 * Lets code and an AI read, draw and delete the page's measurements while it
 * runs, see `measurements-api.ts`. Headless; on a page without a
 * `MeasurementsProvider` its functions are there but not available.
 */
export const MeasurementsApi = ({
  carma,
  store,
}: AddonComponentProps<"measurementsApi">) => {
  const measurements = useOptionalMeasurements();
  const latest = useRef(measurements);
  latest.current = measurements;

  useEffect(
    () =>
      registerApiFunctions(
        createMeasurementFunctions({
          carma,
          store,
          measurements: () => latest.current,
        })
      ),
    [carma, store]
  );
  return null;
};
