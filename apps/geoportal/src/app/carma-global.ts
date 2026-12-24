import {
  Deployment,
  resolveDeployment,
  type DeploymentTarget,
} from "@carma-commons/utils";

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
