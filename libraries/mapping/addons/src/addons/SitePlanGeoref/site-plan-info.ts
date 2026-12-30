import { useCallback, useMemo } from "react";
import { LngLatBounds, type Map as MaplibreMap } from "maplibre-gl";

import { useAddonState } from "../../lib/AddonStateContext";
import { formatMeters, isVisibleError, type PickStep } from "./control-points";
import { middleOffset } from "./crop-rect";
import { downloadWithGeoref, isJpeg } from "./jpeg-georef";
import { cornersOf, printedScale, recenterPlan, toLngLat } from "./placement";
import type { SitePlanSelection } from "./SitePlanGeoref";
import { downloadWorldFile } from "./world-file";

/** room for the header, the layer bar and the rotate handle above the plan */
const PLAN_VIEW_PADDING = { top: 170, right: 80, bottom: 80, left: 80 };

const PICK_HINTS: Record<PickStep, string> = {
  plan: "Passpunkt auf dem Plan anklicken, etwa einen Grenzstein. Er springt zur nächsten Linienkreuzung oder Ecke (Alt: frei setzen)",
  resize:
    "Mausrad über dem Plan ändert die Größe um den Passpunkt (Strg: fein, Umschalt: grob). Für den nächsten Passpunkt auf den Plan klicken",
  ground:
    "Jetzt denselben Punkt in der Karte anklicken. Er springt zur nächsten Flurstücks- oder Gebäudeecke (Alt: frei setzen, Esc: verwerfen)",
};

export type SitePlanInfo = {
  title: string;
  /** how the plan lies, one fact per line */
  additionalInfo: string;
  /** what went wrong and what to do next, one per line */
  subtitle: string;
};

const hintOf = ({
  markedRect,
  isLocked,
  isPicking,
  pickStep,
}: SitePlanSelection): string => {
  if (isPicking && pickStep) {
    return PICK_HINTS[pickStep];
  }
  const hint = isLocked
    ? "Der Plan ist fixiert und lässt sich nicht verschieben."
    : "Am Plan ziehen verschiebt ihn, an den Ecken ändert sich die Größe, am Griff über der Oberkante dreht er sich.";
  return markedRect
    ? `${hint} Taste G wechselt zwischen Ausschnitt und ganzem Plan.`
    : hint;
};

export const sitePlanInfoOf = (plan: SitePlanSelection): SitePlanInfo => {
  const { dpi, file, fit, isAlkisMissing, isPicking, isPointRejected } = plan;
  const { metersPerPixel, rotation } = plan.placement;
  const degrees = rotation.toLocaleString("de-DE", {
    maximumFractionDigits: 1,
  });
  const facts = [
    [
      dpi && `Maßstab 1:${Math.round(printedScale(dpi, metersPerPixel))}`,
      `Drehung ${degrees}°`,
    ]
      .filter(Boolean)
      .join(" · "),
  ];
  if (fit?.count) {
    const points = fit.count === 1 ? "1 Passpunkt" : `${fit.count} Passpunkte`;
    facts.push(
      isVisibleError(fit.count, fit.worstError)
        ? `${points}, größte Abweichung ${formatMeters(fit.worstError)}`
        : points
    );
  }
  const notices = [
    isAlkisMissing && "Die ALKIS-Karte konnte nicht geladen werden.",
    plan.isSaveFailed &&
      "Der Plan konnte nicht gespeichert werden. Wurde die Datei verschoben oder geändert, legen Sie sie bitte neu auf die Karte.",
    isPicking &&
      isPointRejected &&
      "Der Passpunkt liegt zu nah an einem anderen und wurde verworfen.",
  ].filter(Boolean);
  return {
    title: file.name,
    additionalInfo: facts.join("\n"),
    subtitle: [...notices, hintOf(plan)].join("\n"),
  };
};

export const zoomToPlan = (
  map: MaplibreMap,
  { placement, rect }: Pick<SitePlanSelection, "placement" | "rect">
) => {
  const bounds = new LngLatBounds();
  cornersOf(placement, rect).forEach((corner) =>
    bounds.extend(toLngLat(corner))
  );
  map.fitBounds(bounds, { padding: PLAN_VIEW_PADDING });
};

/** picking and the lock exclude each other */
export const togglePicking = (
  previous: SitePlanSelection | null | undefined
): SitePlanSelection | null =>
  previous
    ? { ...previous, isPicking: !previous.isPicking, isLocked: false }
    : null;

/** always with the marked part, also while the whole scan is shown */
const savePlan = ({
  file,
  imageSize,
  markedRect,
  placement,
  rect,
}: SitePlanSelection) => {
  const saved = markedRect ?? rect;
  return downloadWithGeoref(file, {
    placement: recenterPlan(placement, middleOffset(rect, saved)),
    rect: saved,
    image: imageSize,
  });
};

/** what the host's info box shows of the plan, and what its icons do */
export const useSitePlanActions = () => {
  const [plan, setPlan] = useAddonState("sitePlanGeoref");
  const info = useMemo(() => (plan ? sitePlanInfoOf(plan) : null), [plan]);
  const deselect = useCallback(
    () =>
      setPlan((previous) =>
        previous ? { ...previous, isSelected: false } : null
      ),
    [setPlan]
  );
  return {
    /** null without a plan; names the file, so it stays out of the app's store */
    info,
    /** the whole scan, uncropped; private like `info` */
    imageSrc: plan?.imageSrc,
    isSelected: Boolean(plan?.isSelected),
    isPicking: Boolean(plan?.isPicking),
    deselect,
    togglePicking: () => setPlan(togglePicking),
    zoomTo: (map: MaplibreMap) => {
      if (plan) {
        zoomToPlan(map, plan);
      }
    },
    /** only a JPEG can take its place along */
    canSave: Boolean(plan && isJpeg(plan.file)),
    save: async () => {
      if (!plan) {
        return;
      }
      let isSaveFailed = false;
      try {
        await savePlan(plan);
      } catch (error) {
        console.error("[SITE PLAN] the plan could not be saved", error);
        isSaveFailed = true;
      }
      setPlan((previous) => (previous ? { ...previous, isSaveFailed } : null));
    },
    download: () => {
      if (plan) {
        downloadWorldFile(plan.file.name, plan.placement, plan.rect);
      }
    },
  };
};
