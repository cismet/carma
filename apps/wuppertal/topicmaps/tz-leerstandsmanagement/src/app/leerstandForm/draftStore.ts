import localforage from "localforage";
import dayjs, { type Dayjs } from "dayjs";
import type { CapturedPhoto, Draft, PhotoField } from "../types/form";
import type { LeerstandProperties, PlacedPoint } from "../types/leerstand";
import type { LngLat } from "../types/location";

export interface DraftMeta {
  id: string;
  kind: "new" | "edit";
  leerstandId?: number;
  lngLat: LngLat;
  adresse?: string;
  photoCount: number;
  missingCount: number;
  savedAt: string;
}

interface StoredPhoto {
  id: string;
  file?: File;
  url?: string;
}

type MonthKey = "leerstandSeitMonat" | "verfuegbarMonat" | "mietvertragMonat";

type StoredValues = Omit<Draft, "photos" | MonthKey> & {
  photos: Record<PhotoField, StoredPhoto[]>;
} & Partial<Record<MonthKey, string>>;

interface StoredDraft {
  point: PlacedPoint;
  existing?: LeerstandProperties;
  initial: StoredValues;
  values: StoredValues;
  uploaded: [string, string][];
}

export interface RestoredDraft {
  point: PlacedPoint;
  existing?: LeerstandProperties;
  initial: Draft;
  draft: Draft;
  uploaded: [string, string][];
}

export interface DraftSnapshot {
  point: PlacedPoint;
  existing?: LeerstandProperties;
  initial: Draft;
  draft: Draft;
  uploaded: Map<string, string>;
  adresse?: string;
  missingCount: number;
}

const metaStore = localforage.createInstance({
  name: "tz-leerstandsmanagement-draft-meta",
});
const dataStore = localforage.createInstance({
  name: "tz-leerstandsmanagement-drafts",
});

const keyOf = (user: string, id: string) => `${user}/${id}`;

export const newDraftId = () =>
  `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const editDraftId = (leerstandId: number) => `edit-${leerstandId}`;

const toStored = (draft: Draft): StoredValues => {
  const photos = Object.fromEntries(
    Object.entries(draft.photos).map(([group, list]) => [
      group,
      list.map(({ id, file, url }) => (file ? { id, file } : { id, url })),
    ])
  ) as Record<PhotoField, StoredPhoto[]>;
  const month = (value?: Dayjs) => value?.format("YYYY-MM-DD");
  return {
    ...draft,
    photos,
    leerstandSeitMonat: month(draft.leerstandSeitMonat),
    verfuegbarMonat: month(draft.verfuegbarMonat),
    mietvertragMonat: month(draft.mietvertragMonat),
  };
};

const fromStored = (stored: StoredValues): Draft => {
  const photos = Object.fromEntries(
    Object.entries(stored.photos).map(([group, list]) => [
      group,
      list.flatMap(({ id, file, url }): CapturedPhoto[] =>
        file ? [{ id, file, url: "" }] : url ? [{ id, url }] : []
      ),
    ])
  ) as Record<PhotoField, CapturedPhoto[]>;
  const month = (value?: string) => (value ? dayjs(value) : undefined);
  return {
    ...stored,
    photos,
    leerstandSeitMonat: month(stored.leerstandSeitMonat),
    verfuegbarMonat: month(stored.verfuegbarMonat),
    mietvertragMonat: month(stored.mietvertragMonat),
  };
};

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const subscribeDrafts = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

let queue: Promise<unknown> = Promise.resolve();
const enqueue = <T>(op: () => Promise<T>): Promise<T> => {
  const next = queue.then(op, op);
  queue = next.catch(() => undefined);
  return next;
};

export const writeDraft = (user: string, id: string, s: DraftSnapshot) =>
  enqueue(async () => {
    const data: StoredDraft = {
      point: s.point,
      existing: s.existing,
      initial: toStored(s.initial),
      values: toStored(s.draft),
      uploaded: [...s.uploaded.entries()],
    };
    const meta: DraftMeta = {
      id,
      kind: s.existing ? "edit" : "new",
      leerstandId: s.existing?.id,
      lngLat: s.point.lngLat,
      adresse: s.adresse,
      photoCount: Object.values(s.draft.photos).flat().length,
      missingCount: s.missingCount,
      savedAt: new Date().toISOString(),
    };
    await dataStore.setItem(keyOf(user, id), data);
    await metaStore.setItem(keyOf(user, id), meta);
    notify();
  });

export const deleteDraft = (user: string, id: string) =>
  enqueue(async () => {
    const key = keyOf(user, id);
    const had = (await metaStore.getItem(key)) !== null;
    await metaStore.removeItem(key);
    await dataStore.removeItem(key);
    if (had) notify();
  });

export const loadDraft = async (
  user: string,
  id: string
): Promise<RestoredDraft | undefined> => {
  await queue;
  const data = await dataStore.getItem<StoredDraft>(keyOf(user, id));
  if (!data) return undefined;
  return {
    point: data.point,
    existing: data.existing,
    initial: fromStored(data.initial),
    draft: fromStored(data.values),
    uploaded: data.uploaded,
  };
};

export const listDrafts = async (user: string) => {
  const prefix = keyOf(user, "");
  const drafts: DraftMeta[] = [];
  await metaStore.iterate<DraftMeta, void>((meta, key) => {
    if (key.startsWith(prefix)) drafts.push(meta);
  });
  return drafts.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
};
