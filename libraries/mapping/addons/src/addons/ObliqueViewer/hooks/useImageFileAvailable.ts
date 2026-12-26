import { useEffect, useState } from "react";

/**
 * Urls the server has answered with a file. Only the yes is kept: a missing
 * file may still arrive (a flight's levels are written while it is live) and
 * a server that was down may be back, so a no is asked again next time.
 */
const knownAvailable = new Set<string>();

/**
 * Whether the server has the file behind `url`: null while asking (or when
 * not asked), then true or false. A HEAD request, so nothing is downloaded;
 * a network error counts as missing.
 */
export const useImageFileAvailable = (
  url: string | null,
  enabled: boolean
): boolean | null => {
  const [answer, setAnswer] = useState<{ url: string; available: boolean } | null>(
    null
  );

  useEffect(() => {
    if (!enabled || !url || knownAvailable.has(url)) return undefined;
    const controller = new AbortController();
    fetch(url, { method: "HEAD", mode: "cors", signal: controller.signal })
      .then((response) => {
        if (response.ok) knownAvailable.add(url);
        setAnswer({ url, available: response.ok });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.debug("[OBLIQUE] image file check failed", url, error);
        setAnswer({ url, available: false });
      });
    return () => controller.abort();
  }, [url, enabled]);

  if (!enabled || !url) return null;
  if (knownAvailable.has(url)) return true;
  return answer?.url === url ? answer.available : null;
};
