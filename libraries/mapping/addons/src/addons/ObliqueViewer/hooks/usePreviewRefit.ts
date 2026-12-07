import { useEffect } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { ObliqueDataset } from "../types";
import { clamp, type TweenHandle } from "../utils/cameraMath";
import { setFov, tweenFov } from "../utils/obliqueCamera";
import { fitPreviewFov, topControlElements } from "../utils/previewFit";

/** how long the fov takes to follow the controls, ms */
const REFIT_MS = 300;

const tanHalf = (deg: number) => Math.tan((deg * Math.PI) / 360);

/**
 * Keeps the open preview clear of the controls at the top: when the ribbon
 * opens, closes or grows, or the map changes size, the fov eases to the new
 * fit, zoomed in or out against it as far as before. Off during flights,
 * which land at a fit of their own.
 */
export const usePreviewRefit = ({
  map,
  enabled,
  dataset,
  cameraId,
}: {
  map: MaplibreMap | null;
  enabled: boolean;
  dataset: ObliqueDataset;
  cameraId: string | null;
}): void => {
  useEffect(() => {
    if (!map || !enabled || !cameraId) return undefined;

    let fit = fitPreviewFov(map, dataset, cameraId);
    // the fov a running refit is heading for
    let target: number | null = null;
    let fovTween: TweenHandle | null = null;
    let frame: number | null = null;

    const refit = () => {
      frame = null;
      const nextFit = fitPreviewFov(map, dataset, cameraId);
      if (nextFit === null) return;
      if (fit === null || Math.abs(nextFit - fit) < 1e-3) {
        fit = nextFit;
        return;
      }
      const zoomed =
        tanHalf(target ?? map.getVerticalFieldOfView()) / tanHalf(fit);
      fit = nextFit;
      const to = clamp(
        (360 / Math.PI) * Math.atan(tanHalf(nextFit) * zoomed),
        dataset.minFovDeg,
        dataset.maxFovDeg
      );
      target = to;
      fovTween?.cancel();
      fovTween = tweenFov(
        map,
        to,
        REFIT_MS,
        (value) => setFov(map, value),
        () => {
          target = null;
          fovTween = null;
        }
      );
    };
    const schedule = () => {
      frame ??= requestAnimationFrame(refit);
    };

    const sizes = new ResizeObserver(schedule);
    const observeControls = () => {
      sizes.disconnect();
      sizes.observe(map.getContainer());
      for (const element of topControlElements()) sizes.observe(element);
    };
    observeControls();
    // the ribbon comes and goes as an element of its own
    const elements = new MutationObserver(() => {
      observeControls();
      schedule();
    });
    elements.observe(document.body, { childList: true, subtree: true });

    return () => {
      elements.disconnect();
      sizes.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      fovTween?.cancel();
      if (target !== null) setFov(map, target);
    };
  }, [map, enabled, dataset, cameraId]);
};
