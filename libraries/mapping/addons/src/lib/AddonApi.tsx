import { useEffect, useRef } from "react";

import { declareApiFunctions, registerApiFunctions } from "@carma-api";

import { addonApiFunctions } from "./addon-api";
import { useAddonControl } from "./addon-control";
import { createAddonControlFunctions } from "./addon-control-functions";

/**
 * The addons' side of the carma API that does not depend on any of them
 * running: it makes the functions of every addon known, so a call to one that
 * is off names the addon it needs, and it carries out `addons.*` and
 * `workflows.*`. Mounted by `AddonHost` on every page with addons.
 */
export const AddonApi = () => {
  const addons = useAddonControl();
  const latest = useRef(addons);
  latest.current = addons;

  useEffect(() => {
    declareApiFunctions(addonApiFunctions);
    return registerApiFunctions(
      createAddonControlFunctions(() => latest.current)
    );
  }, []);

  return null;
};
