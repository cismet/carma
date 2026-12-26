import { useCallback, useRef, useState } from "react";

import { strings } from "../strings.de";
import { downloadAsBlobAsync } from "../utils/imageUrls";

type DownloadState = { downloading: boolean; percent: number | null };

const IDLE: DownloadState = { downloading: false, percent: null };

/**
 * One image download at a time, with its progress for the button's label.
 *
 * The full image is some 20 MB and arrives through `fetch` before the
 * browser saves it, so without a sign of progress the button looks dead for
 * seconds and invites a second click, which fetched the same file again.
 * A click while a download runs is ignored now, and the label counts up.
 */
export const useImageDownload = () => {
  const [state, setState] = useState<DownloadState>(IDLE);
  const runningRef = useRef(false);

  const start = useCallback((url: string, filename: string) => {
    if (runningRef.current) return;
    runningRef.current = true;
    setState({ downloading: true, percent: null });
    void downloadAsBlobAsync(url, filename, (fraction) => {
      // whole percents only, so a chunk does not cost a render each
      const percent = Math.floor(fraction * 100);
      setState((previous) =>
        previous.percent === percent ? previous : { downloading: true, percent }
      );
    }).finally(() => {
      runningRef.current = false;
      setState(IDLE);
    });
  }, []);

  /** "Herunterladen", or how far the running download is */
  const label = !state.downloading
    ? strings.downloadImage
    : state.percent === null
    ? strings.downloadingImage
    : `${strings.downloadingImage} ${state.percent} %`;

  return { downloading: state.downloading, label, start };
};
