import { useMemo } from "react";

import { isLocalhostHostname } from "../../hostname";

export const Deployment = {
  LOCAL_DEV: "localDev",
  DEV: "dev",
  PR: "pr",
  LIVE: "live",
} as const;

export type DeploymentTarget = (typeof Deployment)[keyof typeof Deployment];

type ResolveDeploymentOptions = {
  hostname?: string | null;
};

// Every PR and app has its own repository in this organisation: pr-<number>-<app>
const PR_HOSTNAMES = "carma-pr-deployments.github.io";
const DEV_HOSTNAMES = [
  "carma-dev-deployments.github.io",
  "carma-dev-playground-deployments.github.io",
];
const LIVE_HOSTNAMES = "digital-twin-wuppertal-live.github.io";

const matchesHostname = (
  hostname: string | null | undefined,
  candidates: string | string[]
): boolean => {
  if (!hostname) {
    return false;
  }
  return Array.isArray(candidates)
    ? candidates.includes(hostname)
    : candidates === hostname;
};

export const resolveDeployment = ({
  hostname = typeof window !== "undefined"
    ? window.location.hostname
    : undefined,
}: ResolveDeploymentOptions = {}): DeploymentTarget | null => {
  switch (true) {
    case isLocalhostHostname(hostname):
      return Deployment.LOCAL_DEV;
    case matchesHostname(hostname, PR_HOSTNAMES):
      return Deployment.PR;
    case matchesHostname(hostname, DEV_HOSTNAMES):
      return Deployment.DEV;
    case matchesHostname(hostname, LIVE_HOSTNAMES):
      return Deployment.LIVE;
    default:
      return null;
  }
};

export const useDeployment = (): DeploymentTarget | null => {
  const hostname =
    typeof window !== "undefined" ? window.location.hostname : undefined;

  return useMemo(() => resolveDeployment({ hostname }), [hostname]);
};

export const useLiveDeployment = (): boolean =>
  useDeployment() === Deployment.LIVE;

export const useDevDeployment = (): boolean =>
  useDeployment() === Deployment.DEV;

/** the built apps that carry it; a host the list does not know stays without */
const EXPOSED_ON: readonly (DeploymentTarget | null)[] = [
  Deployment.LOCAL_DEV,
  Deployment.DEV,
  Deployment.PR,
];

/**
 * Whether the page hands its carma API out as `window.carma`, for tests, the
 * console and Claude: on every dev server, whatever its host name, and in a
 * build on this machine, the dev deployment or a PR preview. Not on live, and
 * not on a customer's own host.
 */
export const exposesCarmaGlobal = (
  isDevServer: boolean,
  hostname?: string
): boolean =>
  isDevServer || EXPOSED_ON.includes(resolveDeployment({ hostname }));
