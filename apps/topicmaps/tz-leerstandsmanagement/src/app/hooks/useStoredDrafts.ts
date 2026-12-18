import { useEffect, useMemo, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import {
  listDrafts,
  subscribeDrafts,
  type DraftMeta,
} from "../leerstandForm/draftStore";

export interface DraftFeatureProperties {
  draftId: string;
  kind: DraftMeta["kind"];
  leerstandId?: number;
}

export type DraftFeatureCollection = FeatureCollection<
  Point,
  DraftFeatureProperties
>;

const DRAFT_FEATURE_ID_OFFSET = 1_000_000_000;

export const useStoredDrafts = (user: string | undefined) => {
  const [drafts, setDrafts] = useState<DraftMeta[]>([]);

  useEffect(() => {
    if (!user) {
      setDrafts([]);
      return;
    }
    let cancelled = false;
    const load = () =>
      listDrafts(user)
        .then((list) => {
          if (!cancelled) setDrafts(list);
        })
        .catch((e) => console.warn("[LEERSTAND] drafts not readable", e));
    void load();
    const unsubscribe = subscribeDrafts(() => void load());
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user]);

  const shapeKey = drafts
    .map((d) => `${d.id}|${d.kind}|${d.lngLat.join(",")}`)
    .join(";");
  const featureCollection = useMemo<DraftFeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: drafts.map((d, i) => ({
        type: "Feature",
        id: DRAFT_FEATURE_ID_OFFSET + i,
        geometry: { type: "Point", coordinates: d.lngLat },
        properties: {
          draftId: d.id,
          kind: d.kind,
          leerstandId: d.leerstandId,
        },
      })),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shapeKey]
  );

  return { drafts, featureCollection };
};
