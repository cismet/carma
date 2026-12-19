import type { CSSProperties, FC, ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faComment,
  faExternalLink,
  faFileArrowDown,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { Tooltip } from "antd";

import { ContactMailButton } from "@carma-mapping/components";

import { FEEDBACK_MAIL, IMAGE_ACTIONS_SCREEN_INSET } from "./config";
import {
  PREVIEW_HEIGHT_VAR,
  PREVIEW_PAN_X_VAR,
  PREVIEW_PAN_Y_VAR,
  PREVIEW_WIDTH_VAR,
} from "./hooks/usePreviewSizeSync";
import {
  IMAGE_ACTION_EDGE_ATTRIBUTE,
  type ImageActionEdge,
} from "./hooks/useImageActionsClearOfControls";
import { useImageDownload } from "./hooks/useImageDownload";
import { activeSeriesOption, useObliqueViewerActions } from "./oblique-actions";
import { strings } from "./strings.de";
import { obliqueDownloadName } from "./utils/imageUrls";

/** how far the buttons keep from the image's edge */
const INSET_PX = 10;

type ImageActionsProps = {
  imageId: string;
  /** the image at download quality; null for a flight without the JPEG levels */
  downloadUrl: string | null;
  /**
   * Whether the server has that file: null while asking, false when it is
   * missing. The open and download buttons stay greyed out until it is true.
   */
  downloadAvailable: boolean | null;
  /** the principal point's offsets, as the image is placed with them */
  xOffset: number;
  yOffset: number;
  /** false while the image is hidden, e.g. during a hop to a sibling */
  shown: boolean;
  onClose?: () => void;
  /** what sits at the bottom centre when there is nothing to download */
  bottomCenter?: ReactNode;
};

const BUTTON_CLASS =
  "pointer-events-auto inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border-0 bg-white/90 text-sm text-gray-700 shadow-md backdrop-blur-sm hover:bg-white hover:text-gray-900 disabled:cursor-default disabled:text-gray-400 disabled:hover:bg-white/90 disabled:hover:text-gray-400";

const PillButton = ({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: Parameters<typeof FontAwesomeIcon>[0]["icon"];
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    className={`${BUTTON_CLASS} h-8 px-3`}
    disabled={disabled}
    onClick={onClick}
  >
    <FontAwesomeIcon icon={icon} />
    {label}
  </button>
);

/** one edge of the box: the image's edge, kept inside the screen's free area */
const edge = (expression: string, screenInsetPx: number): string =>
  `max(${screenInsetPx}px, calc(${expression} + ${INSET_PX}px))`;

const n = (value: number): string => value.toFixed(4);

/**
 * The image's own buttons, on the image: the feedback mail top left, the
 * close top right, opening and downloading the full image along the bottom.
 *
 * The box is the image's box as `PreviewImage` places it (centred on the
 * principal point, sized by the size sync's CSS variables), cut to the
 * screen's free area, so a preview zoomed past the screen keeps its
 * buttons in view and clear of the app's header and control column.
 * The image's roll is left out: a tilted button reads worse than one a
 * degree off the image's edge.
 */
export const ImageActions: FC<ImageActionsProps> = ({
  imageId,
  downloadUrl,
  downloadAvailable,
  xOffset,
  yOffset,
  shown,
  onClose,
  bottomCenter,
}) => {
  // the year goes into the saved file's name
  const { seriesId, seriesOptions } = useObliqueViewerActions();
  const seriesLabel = activeSeriesOption(seriesId, seriesOptions)?.label;
  const download = useImageDownload();
  const w = `var(${PREVIEW_WIDTH_VAR}, 0px)`;
  const h = `var(${PREVIEW_HEIGHT_VAR}, 0px)`;
  const px = `var(${PREVIEW_PAN_X_VAR}, 0px)`;
  const py = `var(${PREVIEW_PAN_Y_VAR}, 0px)`;
  // the image's left edge sits at 50% + pan + (xOffset - 0.5) * width, its
  // right edge one width further; top and bottom alike
  const box: CSSProperties = {
    position: "absolute",
    left: edge(
      `50% + ${px} + ${n(xOffset - 0.5)} * ${w}`,
      IMAGE_ACTIONS_SCREEN_INSET.left
    ),
    right: edge(
      `50% - ${px} - ${n(xOffset + 0.5)} * ${w}`,
      IMAGE_ACTIONS_SCREEN_INSET.right
    ),
    top: edge(
      `50% + ${py} + ${n(yOffset - 0.5)} * ${h}`,
      IMAGE_ACTIONS_SCREEN_INSET.top
    ),
    bottom: edge(
      `50% - ${py} - ${n(yOffset + 0.5)} * ${h}`,
      IMAGE_ACTIONS_SCREEN_INSET.bottom
    ),
    pointerEvents: "none",
    zIndex: 4,
    opacity: shown ? 1 : 0,
    visibility: shown ? "visible" : "hidden",
    transition: shown ? "opacity 0.4s linear" : "none",
  };

  // A group along the top or bottom edge moves past the map's controls,
  // down or up, while it would sit under one
  // (`useImageActionsClearOfControls`). The outer div stays where it is
  // placed and tells where the group belongs; the inner one moves.
  const edgeGroup = (
    edge: ImageActionEdge,
    style: CSSProperties,
    child: ReactNode
  ) => (
    <div
      {...{ [IMAGE_ACTION_EDGE_ATTRIBUTE]: edge }}
      style={{ position: "absolute", ...style }}
    >
      <div style={{ transition: "transform 0.15s ease-out" }}>{child}</div>
    </div>
  );

  return (
    <div style={box} data-test-id="oblique-image-actions">
      {edgeGroup(
        "top",
        { left: 0, top: 0 },
        <ContactMailButton
          {...FEEDBACK_MAIL}
          imageId={imageId}
          imageUri={(downloadAvailable && downloadUrl) || undefined}
          renderTrigger={(open) => (
            <Tooltip title={strings.requestReview} placement="bottom">
              <span>
                <PillButton
                  icon={faComment}
                  label={strings.feedback}
                  onClick={open}
                />
              </span>
            </Tooltip>
          )}
        />
      )}
      {onClose &&
        edgeGroup(
          "top",
          { right: 0, top: 0 },
          <Tooltip title={strings.closePreviewTooltip} placement="bottom">
            <button
              type="button"
              aria-label={strings.closePreviewTooltip}
              className={`${BUTTON_CLASS} h-[30px] w-[30px] justify-center rounded-full p-0`}
              onClick={onClose}
            >
              <FontAwesomeIcon icon={faXmark} />
            </button>
          </Tooltip>
        )}
      {!downloadUrl &&
        bottomCenter &&
        edgeGroup(
          "bottom",
          { left: "50%", bottom: 0, transform: "translateX(-50%)" },
          bottomCenter
        )}
      {downloadUrl &&
        edgeGroup(
          "bottom",
          { left: "50%", bottom: 0, transform: "translateX(-50%)" },
          // the span takes the hover, as disabled buttons fire no events
          <Tooltip
            title={
              downloadAvailable === false ? strings.imageUnavailable : undefined
            }
            placement="top"
          >
            <span className="pointer-events-auto flex gap-2">
              <PillButton
                icon={faExternalLink}
                label={strings.openImage}
                disabled={downloadAvailable !== true}
                onClick={() => window.open(downloadUrl, "_blank")}
              />
              <PillButton
                icon={faFileArrowDown}
                label={download.label}
                disabled={downloadAvailable !== true}
                onClick={() =>
                  download.start(
                    downloadUrl,
                    obliqueDownloadName(downloadUrl, seriesLabel)
                  )
                }
              />
            </span>
          </Tooltip>
        )}
    </div>
  );
};
