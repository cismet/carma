import { useEffect, useState } from "react";

import { getMeshGroundStyleUrl } from "@carma-mapping/engines/maplibre";

// one fetch per style URL for the whole app; the map fetches it too, so it
// usually comes from the browser cache
const groundByStyleUrl = new Map<string, Promise<string | undefined>>();
const fetchGround = (url: string): Promise<string | undefined> => {
  let pending = groundByStyleUrl.get(url);
  if (!pending) {
    pending = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${response.status} ${url}`);
        return response.json();
      })
      .then(getMeshGroundStyleUrl)
      .catch(() => {
        // the next mesh switch asks again
        groundByStyleUrl.delete(url);
        return undefined;
      });
    groundByStyleUrl.set(url, pending);
  }
  return pending;
};

/**
 * The ground beneath the meshes on the map: the first of their styles that
 * names one decides, see `getMeshGroundStyleUrl`.
 */
export const useMeshGroundStyle = (
  styles: readonly string[] | undefined
): string | undefined => {
  const key = JSON.stringify(styles ?? []);
  const [found, setFound] = useState<{ key: string; ground?: string }>();

  useEffect(() => {
    let active = true;
    Promise.all((JSON.parse(key) as string[]).map(fetchGround)).then(
      (grounds) => {
        if (active) {
          setFound({ key, ground: grounds.find((ground) => !!ground) });
        }
      }
    );
    return () => {
      active = false;
    };
  }, [key]);

  // never the previous mesh's ground under the new one
  return found?.key === key ? found.ground : undefined;
};
