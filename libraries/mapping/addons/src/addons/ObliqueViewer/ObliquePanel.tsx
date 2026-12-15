import { useMemo, useState, type ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowDown,
  faArrowLeft,
  faArrowRight,
  faArrowUp,
  faChevronDown,
  faChevronUp,
  faExternalLink,
  faFileArrowDown,
  faRotateLeft,
  faRotateRight,
  faXmark,
  faPlane,
} from "@fortawesome/free-solid-svg-icons";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { Slider, Tooltip } from "antd";

import { ContactMailButton } from "@carma-mapping/components";

import { useIsAdminMode } from "../../lib/admin-mode";
import { BACKDROP_LOOK_BOUNDS, FEEDBACK_MAIL } from "./config";
import { useImageDownload } from "./hooks/useImageDownload";
import {
  activeSeriesOption,
  useObliqueViewerActions,
  type ObliqueSeriesOption,
} from "./oblique-actions";
import { strings } from "./strings.de";
import type { CardinalDirection, ObliqueBackdropLook } from "./types";
import { obliqueDownloadName } from "./utils/imageUrls";
import {
  CARDINALS_CLOCKWISE,
  CardinalDirectionEnum,
  cardinalLetter,
  headingRelativeSlots,
} from "./utils/orientation";

const IconButton = ({
  label,
  icon,
  disabled,
  active,
  onClick,
}: {
  label: string;
  icon: IconDefinition;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
}) => (
  <Tooltip title={label} placement="top">
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent hover:bg-black/5 disabled:cursor-default disabled:text-gray-300 disabled:hover:bg-transparent ${
        active ? "text-blue-600" : "text-gray-600"
      }`}
    >
      <FontAwesomeIcon icon={icon} />
    </button>
  </Tooltip>
);

/** one key of the arrow block; turn keys sit on grey to read as another kind */
const KeyCap = ({
  label,
  icon,
  disabled,
  turn,
  onClick,
}: {
  label: string;
  icon: IconDefinition;
  disabled?: boolean;
  turn?: boolean;
  onClick: () => void;
}) => (
  <Tooltip title={label} placement="top">
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-[26px] w-[30px] cursor-pointer items-center justify-center border-0 text-xs text-gray-700 hover:bg-blue-50 hover:text-blue-600 disabled:cursor-default disabled:text-gray-300 disabled:hover:bg-transparent ${
        turn ? "bg-gray-50 disabled:hover:bg-gray-50" : "bg-white"
      }`}
    >
      <FontAwesomeIcon icon={icon} />
    </button>
  </Tooltip>
);

/**
 * The arrow keys as one block, like a keyboard's: turn, ahead, turn on
 * top; left, back, right below.
 */
const ArrowKeys = ({ children }: { children: ReactNode }) => (
  <div className="grid shrink-0 grid-cols-3 gap-px overflow-hidden rounded-lg border border-solid border-gray-200 bg-gray-200 shadow-sm">
    {children}
  </div>
);

const Divider = () => <span className="h-7 w-px shrink-0 bg-gray-200" />;

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <section className="min-w-0">
    <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-gray-500">
      {title}
    </h3>
    <div className="flex flex-col gap-1.5">{children}</div>
  </section>
);

/** one knob of the backdrop look: name, slider over its bounds, value */
const LookSlider = ({
  label,
  knob,
  value,
  onChange,
}: {
  label: string;
  knob: keyof ObliqueBackdropLook;
  value: number;
  onChange: (value: number) => void;
}) => {
  const [min, max] = BACKDROP_LOOK_BOUNDS[knob];
  return (
    <label className="m-0 grid grid-cols-[92px_minmax(0,1fr)_64px] items-center gap-3 text-sm text-gray-700">
      <span>{label}</span>
      <Slider
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={onChange}
        tooltip={{ open: false }}
        style={{ margin: 0 }}
      />
      <span className="text-right tabular-nums">{Math.round(value)} %</span>
    </label>
  );
};

/** what each sector button does, as its tooltip */
const ALIGN_LABEL: Record<CardinalDirection, string> = {
  [CardinalDirectionEnum.North]: strings.alignNorth,
  [CardinalDirectionEnum.East]: strings.alignEast,
  [CardinalDirectionEnum.South]: strings.alignSouth,
  [CardinalDirectionEnum.West]: strings.alignWest,
};

/** the four sectors as a segmented control; the active one is lit */
const SectorSwitch = ({
  active,
  disabled,
  onSelect,
}: {
  active: CardinalDirection | null;
  disabled: boolean;
  onSelect: (direction: CardinalDirection) => void;
}) => (
  <div className="inline-flex shrink-0 gap-1 rounded-lg bg-gray-100 p-1">
    {CARDINALS_CLOCKWISE.map((direction) => (
      // the span carries the tooltip, a disabled button fires no hover
      <Tooltip key={direction} title={ALIGN_LABEL[direction]} placement="top">
        <span className="inline-flex">
          <button
            type="button"
            aria-label={ALIGN_LABEL[direction]}
            disabled={disabled || direction === active}
            onClick={() => onSelect(direction)}
            className={`h-6 w-7 cursor-pointer rounded-md border-0 text-xs font-semibold disabled:cursor-default ${
              direction === active
                ? "bg-white text-gray-900 shadow-sm"
                : "bg-transparent text-gray-500 hover:text-gray-900"
            }`}
            aria-pressed={direction === active}
          >
            {cardinalLetter(direction)}
          </button>
        </span>
      </Tooltip>
    ))}
  </div>
);

/** the flights as a segmented control, the year on each, the flight as tooltip */
const SeriesSwitch = ({
  options,
  active,
  disabled,
  onSelect,
}: {
  options: readonly ObliqueSeriesOption[];
  active: string | undefined;
  disabled: boolean;
  onSelect: (id: string) => void;
}) => (
  <div className="inline-flex shrink-0 gap-1 rounded-lg bg-gray-100 p-1">
    {options.map((option) => (
      <Tooltip key={option.id} title={option.title} placement="top">
        <button
          type="button"
          disabled={disabled || option.id === active}
          onClick={() => onSelect(option.id)}
          className={`h-6 cursor-pointer rounded-md border-0 px-2 text-xs font-semibold tabular-nums disabled:cursor-default ${
            option.id === active
              ? "bg-white text-gray-900 shadow-sm"
              : "bg-transparent text-gray-500 hover:text-gray-900 disabled:hover:text-gray-500"
          }`}
          aria-pressed={option.id === active}
        >
          {option.label}
        </button>
      </Tooltip>
    ))}
  </div>
);

/** a segmented pair, for the preview quality */
const Segmented = <T extends string>({
  value,
  options,
  disabled,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  disabled?: boolean;
  onChange: (value: T) => void;
}) => (
  <div className="inline-flex gap-1 rounded-lg bg-gray-100 p-1">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        disabled={disabled}
        onClick={() => onChange(option.value)}
        className={`cursor-pointer rounded-md border-0 px-2.5 py-0.5 text-sm disabled:cursor-default disabled:opacity-50 ${
          option.value === value
            ? "bg-white text-gray-900 shadow-sm"
            : "bg-transparent text-gray-500 hover:text-gray-900"
        }`}
        aria-pressed={option.value === value}
      >
        {option.label}
      </button>
    ))}
  </div>
);

const RibbonButton = ({
  label,
  icon,
  disabled,
  tooltip,
  onClick,
}: {
  label: string;
  icon: IconDefinition;
  disabled?: boolean;
  tooltip?: string;
  onClick: () => void;
}) => {
  const button = (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border border-solid border-gray-200 bg-white px-3 py-1 text-sm text-gray-700 hover:bg-gray-50 disabled:cursor-default disabled:text-gray-300 disabled:hover:bg-white"
    >
      <FontAwesomeIcon icon={icon} />
      {label}
    </button>
  );
  return tooltip ? (
    <Tooltip title={tooltip} placement="top">
      {/* the span carries the tooltip, a disabled button fires no hover */}
      <span className="inline-flex">{button}</span>
    </Tooltip>
  ) : (
    button
  );
};

/**
 * The ribbon under the layer bar: the turns, the sibling steps and the
 * flight to the image. In admin mode (`ff=admin`) it also folds out the
 * image's links and the look of the backdrop; visitors do not get these,
 * and give feedback on the shown photo instead.
 */
export const ObliquePanel = () => {
  const {
    isLoading,
    isAllDataReady,
    error,
    selectedImageId,
    activeDirection,
    siblingIds,
    previewVisible,
    isBusy,
    previewQuality,
    backdropLook,
    downloadUrl,
    downloadAvailable,
    seriesId,
    seriesOptions,
    jpegPreviews,
    imageLabel,
    sendRequest,
    setSeries,
    setPreviewQuality,
    setBackdropLook,
    resetLook,
  } = useObliqueViewerActions();

  const isAdminMode = useIsAdminMode();
  const [expanded, setExpanded] = useState(false);
  const settingsOpen = isAdminMode && expanded;
  const download = useImageDownload();

  const ready = isAllDataReady && selectedImageId !== null;
  const held = isBusy || !ready;

  // the arrows are heading-relative: the sector ahead sits on top
  const slots = useMemo(
    () => headingRelativeSlots(activeDirection ?? CardinalDirectionEnum.North),
    [activeDirection]
  );
  const arrow = (direction: CardinalDirection, icon: IconDefinition, title: string) => (
    <KeyCap
      label={title}
      icon={icon}
      disabled={held || !siblingIds[direction]}
      onClick={() => sendRequest({ type: "sibling", direction })}
    />
  );

  const status = error
    ? error
    : isLoading
    ? strings.loadingData
    : selectedImageId
    ? imageLabel
    : strings.noImage;

  return (
    <div
      className={`relative max-w-[100vw] shrink-0 bg-white rounded-[10px] px-4 py-2 shadow-lg ${
        // collapsed it is as wide as its controls; the sliders below need room
        settingsOpen
          ? "w-[100vw] sm:w-[86vw] sm:max-w-[680px] md:max-w-[760px]"
          : "w-max"
      }`}
      data-test-id="oblique-viewer"
    >
      {/* No title here: the layer-bar row the ribbon hangs off already carries
          it, and repeating it costs the width the controls want. */}
      <div className="flex items-center gap-1.5 text-sm text-gray-700">
        {seriesOptions.length > 1 && (
          <>
            <SeriesSwitch
              options={seriesOptions}
              active={activeSeriesOption(seriesId, seriesOptions)?.id}
              disabled={isBusy}
              onSelect={setSeries}
            />
            <Divider />
          </>
        )}
        <SectorSwitch
          active={activeDirection}
          disabled={held}
          onSelect={(direction) => sendRequest({ type: "rotateTo", direction })}
        />

        <Divider />

        <ArrowKeys>
          <KeyCap
            label={strings.rotateLeft}
            icon={faRotateLeft}
            turn
            disabled={held}
            onClick={() => sendRequest({ type: "rotate", clockwise: false })}
          />
          {arrow(slots.bottomDir, faArrowUp, strings.siblingUp)}
          <KeyCap
            label={strings.rotateRight}
            icon={faRotateRight}
            turn
            disabled={held}
            onClick={() => sendRequest({ type: "rotate", clockwise: true })}
          />
          {arrow(slots.rightDir, faArrowLeft, strings.siblingLeft)}
          {arrow(slots.topDir, faArrowDown, strings.siblingDown)}
          {arrow(slots.leftDir, faArrowRight, strings.siblingRight)}
        </ArrowKeys>

        <Divider />

        <RibbonButton
          label={previewVisible ? strings.closePreview : strings.flyToImage}
          icon={previewVisible ? faXmark : faPlane}
          tooltip={
            previewVisible
              ? strings.closePreviewTooltip
              : strings.flyToImageTooltip
          }
          disabled={held && !previewVisible}
          onClick={() => sendRequest({ type: "flyToImage" })}
        />

        {isAdminMode && (
          <>
            <span className="grow" />

            <IconButton
              label={expanded ? strings.collapse : strings.expand}
              icon={expanded ? faChevronUp : faChevronDown}
              onClick={() => setExpanded((open) => !open)}
            />
          </>
        )}
      </div>

      {settingsOpen && (
        <div className="mt-2 border-0 border-t border-solid border-gray-200 pt-2">
          <div className="mb-2 flex items-center justify-between gap-4">
            <span className="min-w-0 truncate text-sm text-gray-500 tabular-nums">
              {status}
            </span>
            <button
              type="button"
              className="flex cursor-pointer items-center gap-2 whitespace-nowrap border-0 bg-transparent text-sm text-gray-600 hover:text-gray-900"
              onClick={resetLook}
            >
              <FontAwesomeIcon icon={faRotateLeft} />
              {strings.reset}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-3 lg:grid-cols-2">
            <Section title={strings.sectionImage}>
              <div className="flex flex-wrap items-center gap-2">
                {/* a flight served as AVIF pyramids only has no file to hand out */}
                {jpegPreviews && (
                  <Tooltip
                    title={
                      downloadUrl && downloadAvailable === false
                        ? strings.imageUnavailable
                        : undefined
                    }
                    placement="top"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <RibbonButton
                        label={strings.openImage}
                        icon={faExternalLink}
                        disabled={!downloadUrl || downloadAvailable !== true}
                        onClick={() => {
                          if (downloadUrl) window.open(downloadUrl, "_blank");
                        }}
                      />
                      <RibbonButton
                        label={download.label}
                        icon={faFileArrowDown}
                        disabled={!downloadUrl || downloadAvailable !== true}
                        onClick={() => {
                          if (downloadUrl)
                            download.start(
                              downloadUrl,
                              obliqueDownloadName(
                                downloadUrl,
                                activeSeriesOption(seriesId, seriesOptions)?.label
                              )
                            );
                        }}
                      />
                    </span>
                  </Tooltip>
                )}
                {selectedImageId && (
                  <ContactMailButton
                    width="auto"
                    {...FEEDBACK_MAIL}
                    imageId={selectedImageId}
                    imageUri={(downloadAvailable && downloadUrl) || undefined}
                    tooltip={{ title: strings.requestReview, placement: "top" }}
                  />
                )}
              </div>
            </Section>

            <Section title={strings.sectionLook}>
              {jpegPreviews && (
                <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-3 text-sm text-gray-700">
                  <span>{strings.quality}</span>
                  <Segmented
                    value={previewQuality}
                    disabled={downloadAvailable === false}
                    options={[
                      { value: "standard", label: strings.qualityStandard },
                      { value: "hq", label: strings.qualityHq },
                    ]}
                    onChange={setPreviewQuality}
                  />
                </div>
              )}
              <LookSlider
                label={strings.brightness}
                knob="brightness"
                value={backdropLook.brightness}
                onChange={(brightness) => setBackdropLook({ brightness })}
              />
              <LookSlider
                label={strings.contrast}
                knob="contrast"
                value={backdropLook.contrast}
                onChange={(contrast) => setBackdropLook({ contrast })}
              />
              <LookSlider
                label={strings.saturation}
                knob="saturation"
                value={backdropLook.saturation}
                onChange={(saturation) => setBackdropLook({ saturation })}
              />
            </Section>
          </div>
        </div>
      )}
    </div>
  );
};

/** what the host mounts for the row's interaction button */
export const ObliqueInteractionPanel = () => <ObliquePanel />;
