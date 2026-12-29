import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChevronDown,
  faDownload,
  faLock,
  faLockOpen,
} from "@fortawesome/free-solid-svg-icons";
import { InputNumber, Segmented, Slider, Tooltip } from "antd";

import { useAddonState } from "../../lib/AddonStateContext";
import {
  metersPerScannedPixel,
  printedScale,
  type PlanPlacement,
} from "./placement";
import type { SitePlanSelection } from "./SitePlanGeoref";
import { downloadWorldFile } from "./world-file";

const COMMON_SCALES = [250, 500, 1000];
const HEADING_CLASS =
  "mb-1 mt-0 text-xs font-medium uppercase tracking-wide text-gray-500";
const ICON_BUTTON_CLASS =
  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent hover:bg-black/5";

/**
 * The ribbon under the site plan's row: how much of the map shows through and
 * whether the plan is locked, the download of its position, and behind the
 * chevron its scale and rotation.
 */
export const SitePlanInteractionPanel = () => {
  const [selection, setSelection] = useAddonState("sitePlanGeoref");
  const [expanded, setExpanded] = useState(false);
  if (!selection) {
    return null;
  }
  const { dpi, file, isLocked, isPicking, opacity, placement, rect } =
    selection;
  const patch = (change: Partial<SitePlanSelection>) =>
    setSelection((previous) => (previous ? { ...previous, ...change } : null));
  const place = (change: Partial<PlanPlacement>) =>
    patch({ placement: { ...placement, ...change } });

  const scale = dpi && Math.round(printedScale(dpi, placement.metersPerPixel));
  const setScale = (next: number | null) => {
    if (dpi && next) {
      place({ metersPerPixel: metersPerScannedPixel(dpi, next) });
    }
  };
  const isFixed = Boolean(isLocked || isPicking);
  const lockLabel = isLocked ? "Fixierung lösen" : "Plan fixieren";
  const expandLabel = expanded
    ? "Maßstab und Drehung ausblenden"
    : "Maßstab und Drehung zeigen";

  return (
    <div
      className="relative w-[100vw] sm:w-[86vw] sm:max-w-[680px] md:max-w-[760px] shrink-0 bg-white rounded-[10px] px-4 py-2 shadow-lg"
      data-test-id="site-plan-panel"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_48px_auto_auto_auto] items-center gap-3 text-sm text-gray-700">
        <span>Deckkraft</span>
        <Slider
          // antd hands it on to rc-slider, its own types leave it out
          {...{ ariaLabelForHandle: "Deckkraft" }}
          min={0}
          max={1}
          step={0.01}
          value={opacity}
          onChange={(next: number) => patch({ opacity: next })}
          tooltip={{ open: false }}
          style={{ margin: 0 }}
        />
        <span className="text-right tabular-nums">
          {`${Math.round(opacity * 100)} %`}
        </span>
        <Tooltip title={lockLabel} placement="top">
          <button
            type="button"
            aria-label="Plan fixieren"
            aria-pressed={Boolean(isLocked)}
            onClick={() => patch({ isLocked: !isLocked, isPicking: false })}
            className={`${ICON_BUTTON_CLASS} ${
              isLocked ? "text-[#1677ff]" : "text-gray-600"
            }`}
          >
            <FontAwesomeIcon icon={isLocked ? faLock : faLockOpen} />
          </button>
        </Tooltip>
        <Tooltip
          title="Georeferenz herunterladen: World-Datei in EPSG:25832, neben den Original-Scan legen"
          placement="top"
        >
          <button
            type="button"
            aria-label="Georeferenz herunterladen"
            onClick={() => downloadWorldFile(file.name, placement, rect)}
            className={`${ICON_BUTTON_CLASS} text-gray-600`}
          >
            <FontAwesomeIcon icon={faDownload} />
          </button>
        </Tooltip>
        <Tooltip title={expandLabel} placement="top">
          <button
            type="button"
            aria-label={expandLabel}
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
            className={`${ICON_BUTTON_CLASS} text-gray-600`}
          >
            <FontAwesomeIcon
              icon={faChevronDown}
              style={{
                transform: expanded ? "rotate(180deg)" : undefined,
                transition: "transform 150ms",
              }}
            />
          </button>
        </Tooltip>
      </div>

      {expanded && (
        <div className="mt-2 border-0 border-t border-solid border-gray-200 pt-2 text-sm text-gray-700">
          {isFixed && (
            <p className="mb-2 mt-0 text-gray-500">
              {isLocked
                ? "Der Plan ist fixiert"
                : "Während Passpunkte gesetzt werden, bestimmen sie die Lage"}
            </p>
          )}
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <section>
              <h3 className={HEADING_CLASS}>Maßstab</h3>
              {scale ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Segmented
                    // the app's own margin for labels makes it too tall
                    className="[&_label]:mb-0"
                    disabled={isFixed}
                    // lights up none when the plan lies at another scale
                    value={scale}
                    options={COMMON_SCALES.map((value) => ({
                      value,
                      label: `1:${value}`,
                    }))}
                    onChange={setScale}
                  />
                  <InputNumber
                    aria-label="Eigener Maßstab"
                    className="w-[110px]"
                    prefix="1:"
                    disabled={isFixed}
                    min={50}
                    max={10000}
                    precision={0}
                    value={scale}
                    onChange={setScale}
                  />
                </div>
              ) : (
                <p className="m-0 text-gray-500">
                  Unbekannt, der Scan nennt keine Auflösung
                </p>
              )}
            </section>
            <section>
              <h3 className={HEADING_CLASS}>Drehung</h3>
              <InputNumber
                aria-label="Drehung in Grad, im Uhrzeigersinn"
                className="w-[120px]"
                suffix="°"
                disabled={isFixed}
                min={-180}
                max={180}
                step={0.1}
                precision={2}
                decimalSeparator=","
                value={Math.round(placement.rotation * 100) / 100}
                onChange={(rotation) => {
                  if (rotation !== null) {
                    place({ rotation });
                  }
                }}
              />
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
