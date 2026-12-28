import { useEffect, useRef, useState } from "react";
import {
  flaecheIdOfQm,
  isLinkReachable,
  parseLink,
} from "../helper/leerstandHelper";
import { fetchLocationInfo } from "../helper/locationInfo";
import type {
  CapturedPhoto,
  Draft,
  DraftTextKey,
  PhotoField,
} from "../types/form";
import type { LeerstandProperties, PlacedPoint } from "../types/leerstand";
import type { LocationInfo } from "../types/location";
import type { Lookups } from "../types/lookups";
import {
  PHOTO_GROUPS,
  STEPS,
  deriveDraft,
  draftFromExisting,
  emptyDraft,
  parseFlaeche,
  sameDraft,
  trimmed,
} from "./draft";
import type { RestoredDraft } from "./draftStore";
import { buildReview, missingOf } from "./review";
import { useDraftAutosave } from "./useDraftAutosave";

const useLocationInfo = (jwt: string, point: PlacedPoint) => {
  const [info, setInfo] = useState<LocationInfo>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    fetchLocationInfo(jwt, point.utm)
      .then((result) => {
        if (!cancelled) setInfo(result);
      })
      .catch((e) => {
        console.warn("[LEERSTAND] location info failed", e);
        if (!cancelled) {
          setInfo({});
          setFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jwt, point]);
  return { info, loading, failed };
};

/** debounced reachability check of the typed link */
const useLinkCheck = (link: string | undefined) => {
  const [check, setCheck] = useState<{ url: string; ok: boolean }>();
  useEffect(() => {
    if (!link) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void isLinkReachable(link).then((ok) => {
        if (!cancelled) setCheck({ url: link, ok });
      });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [link]);
  return check;
};

let photoCounter = 0;
const newPhotoId = () => `p-${Date.now().toString(36)}-${(photoCounter += 1)}`;

export const useLeerstandForm = ({
  jwt,
  user,
  point,
  lookups,
  existing,
  draftId,
  restored,
}: {
  jwt: string;
  user: string;
  point: PlacedPoint;
  lookups: Lookups;
  existing?: LeerstandProperties;
  draftId: string;
  restored?: RestoredDraft;
}) => {
  const building = point.building;
  const editing = existing !== undefined;
  const steps = STEPS.filter((s) => editing || !s.editOnly);

  const [initialDraft] = useState<Draft>(
    () =>
      restored?.initial ??
      (existing
        ? draftFromExisting(existing, lookups)
        : emptyDraft(building?.geschosseOberirdisch ?? undefined))
  );
  const [draft, setDraft] = useState<Draft>(restored?.draft ?? initialDraft);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  // photo id -> public URL, so a retry after a failed save uploads nothing twice
  const uploaded = useRef(new Map<string, string>(restored?.uploaded));
  const [linkBlurred, setLinkBlurred] = useState(false);
  const location = useLocationInfo(jwt, point);
  const d = deriveDraft(draft, lookups, useLinkCheck(parseLink(draft.link)));

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const bind = (key: DraftTextKey) => ({
    value: draft[key],
    onChange: (value: string) => set(key, value),
  });

  const setFlaecheId = (id: number) =>
    setDraft((prev) => ({
      ...prev,
      flaecheId: id,
      flaeche:
        flaecheIdOfQm(lookups.flaeche, parseFlaeche(prev.flaeche)) === id
          ? prev.flaeche
          : "",
    }));

  useEffect(() => {
    const created = new Map<string, string>();
    const urlOf = (photo: CapturedPhoto) => {
      if (photo.url || !photo.file) return photo.url;
      const url = created.get(photo.id) ?? URL.createObjectURL(photo.file);
      created.set(photo.id, url);
      return url;
    };
    setDraft((prev) => {
      const all = Object.values(prev.photos).flat();
      if (all.every((p) => p.url || !p.file)) return prev;
      const photos = Object.fromEntries(
        Object.entries(prev.photos).map(([group, list]) => [
          group,
          list.map((p) => ({ ...p, url: urlOf(p) })),
        ])
      ) as Draft["photos"];
      return { ...prev, photos };
    });
    return () => {
      Object.values(draftRef.current.photos)
        .flat()
        .forEach((photo) => {
          if (photo.file && photo.url) URL.revokeObjectURL(photo.url);
        });
    };
  }, []);

  const addPhotos = (group: PhotoField, files: File[]) => {
    const max = PHOTO_GROUPS.find((g) => g.name === group)?.max ?? 0;
    const current = draftRef.current.photos[group];
    const added = files
      .slice(0, Math.max(0, max - current.length))
      .map((file) => ({
        id: newPhotoId(),
        file,
        url: URL.createObjectURL(file),
      }));
    setDraft((prev) => ({
      ...prev,
      photos: {
        ...prev.photos,
        [group]: [...prev.photos[group], ...added].slice(0, max),
      },
    }));
  };

  const removePhoto = (group: PhotoField, id: string) => {
    const photo = draftRef.current.photos[group].find((p) => p.id === id);
    if (photo?.file) URL.revokeObjectURL(photo.url);
    uploaded.current.delete(id);
    setDraft((prev) => ({
      ...prev,
      photos: {
        ...prev.photos,
        [group]: prev.photos[group].filter((p) => p.id !== id),
      },
    }));
  };

  const suggestedAdresse =
    building?.addresses[0] ??
    building?.mainAddress ??
    (location.info?.address
      ? `${location.info.address.street} ${location.info.address.number}`.trim()
      : undefined);
  const adresse = draft.adresse ?? suggestedAdresse ?? "";
  const address = {
    value: adresse,
    suggested: suggestedAdresse,
    isSuggestion:
      suggestedAdresse !== undefined && adresse.trim() === suggestedAdresse,
    searching:
      draft.adresse === undefined && location.loading && !building?.mainAddress,
    choices: building?.addresses ?? [],
  };

  const rows = buildReview({
    draft,
    d,
    lookups,
    editing,
    adresse,
    adresseSearching: address.searching,
    info: location.info,
    infoLoading: location.loading,
    building,
  });

  const missing = missingOf(rows, steps);
  const dirty = !sameDraft(draft, initialDraft);
  const autosave = useDraftAutosave({
    user,
    id: draftId,
    dirty,
    snapshot: () => ({
      point,
      existing,
      initial: initialDraft,
      draft,
      uploaded: uploaded.current,
      adresse: trimmed(adresse),
      missingCount: missing.length,
    }),
  });

  return {
    draft,
    initialDraft,
    set,
    bind,
    setFlaecheId,
    addPhotos,
    removePhoto,
    uploaded,
    d,
    lookups,
    building,
    editing,
    steps,
    location,
    address,
    linkBlurred,
    setLinkBlurred,
    rows,
    missing,
    dirty,
    autosave,
  };
};

export type LeerstandFormState = ReturnType<typeof useLeerstandForm>;
