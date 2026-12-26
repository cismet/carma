import { createContext, type ReactNode } from "react";

import type { EnvirometricsControlState, EnvirometricsSetters } from "./types";

/**
 * The state and setters of an envirometrics map, under the names the apps
 * read them by in the old package: `EnviroMetricMapContext` gives
 * `{ controlState }`, `EnviroMetricMapDispatchContext` the setters.
 */
export const EnviroMetricMapContext = createContext<{
  controlState: EnvirometricsControlState;
}>(null as unknown as { controlState: EnvirometricsControlState });

export const EnviroMetricMapDispatchContext = createContext<EnvirometricsSetters>(
  null as unknown as EnvirometricsSetters
);

export const EnviroMetricMapContextProvider = ({
  children,
  controlState,
  ...setters
}: { children: ReactNode; controlState: EnvirometricsControlState } & EnvirometricsSetters) => (
  <EnviroMetricMapContext.Provider value={{ controlState }}>
    <EnviroMetricMapDispatchContext.Provider value={setters}>
      {children}
    </EnviroMetricMapDispatchContext.Provider>
  </EnviroMetricMapContext.Provider>
);

export default EnviroMetricMapContextProvider;
