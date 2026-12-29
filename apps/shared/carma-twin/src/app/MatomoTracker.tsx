import { ReactNode, useEffect } from "react";
import { MATOMO_MODE, MatomoContext, useMatomo } from "./useMatomo";
import { setTrackEventDelegate } from "./tracking";
import { twin } from "./twin";

interface MatomoTrackerProps {
  children?: ReactNode;
}

const UNTRACKED = {
  currentMatomoMode: MATOMO_MODE.DISABLED,
  trackPageView: () => undefined,
  trackEvent: () => undefined,
};

const ActiveMatomoTracker = ({
  children,
  siteId,
  trackerUrl,
}: MatomoTrackerProps & NonNullable<typeof twin.tracking>) => {
  (window as any)._paq = (window as any)._paq || [];
  (window as any)._paq.push(["disableCookies"]);

  // Initialize Matomo tracking
  const { currentMatomoMode, trackPageView, trackEvent } = useMatomo(
    siteId,
    trackerUrl
  );

  // Expose trackEvent to call sites outside the component tree (the layer
  // handling in resource-layer-updater is a plain module, not a component).
  useEffect(() => {
    setTrackEventDelegate(trackEvent);
    return () => setTrackEventDelegate(null);
  }, [trackEvent]);

  // Provide tracking functions to children via context
  return (
    <MatomoContext.Provider
      value={{ currentMatomoMode, trackPageView, trackEvent }}
    >
      {children}
    </MatomoContext.Provider>
  );
};

/**
 * Component that initializes Matomo tracking and provides tracking functions to children
 * This component should be rendered inside the FeatureFlagProvider. An instance
 * without `tracking` loads no tracker and sends nothing.
 */
export const MatomoTracker = ({ children }: MatomoTrackerProps) =>
  twin.tracking ? (
    <ActiveMatomoTracker {...twin.tracking}>{children}</ActiveMatomoTracker>
  ) : (
    <MatomoContext.Provider value={UNTRACKED}>
      {children}
    </MatomoContext.Provider>
  );

export default MatomoTracker;
