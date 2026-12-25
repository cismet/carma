/**
 * Reads what a Masterportal publishes about itself (`config.json` and the
 * services list, format 2 and 3) into one flat list of entries: which layers
 * the portal offers, where in its theme tree, under which name.
 */

export type MpDataset = {
  md_id?: string;
  md_name?: string;
  show_doc_url?: string;
  /** catalog service, sometimes with the parameters of a request */
  csw_url?: string;
  kategorie_opendata?: string[] | string;
  kategorie_organisation?: string;
};

export type MpGfiTarget =
  | string
  | {
      name: string;
      condition?: string;
      prefix?: string;
      suffix?: string;
      type?: string;
    };

/** one entry of the services list, only what the import reads */
export type MpLayer = {
  id: string;
  name?: string;
  typ?: string;
  url?: string;
  layers?: string;
  singleTile?: boolean;
  minScale?: string | number;
  maxScale?: string | number;
  gfiAttributes?: "showAll" | "ignore" | Record<string, MpGfiTarget>;
  infoFormat?: string;
  legendURL?: string | string[] | boolean;
  legend?: string | string[] | boolean;
  layerAttribution?: string;
  datasets?: MpDataset[];
  time?: unknown;
  isSecured?: boolean;
};

type MpElement = Partial<Omit<MpLayer, "id">> & {
  id?: string | string[];
  type?: string;
  elements?: MpElement[];
  /** format 2 */
  Titel?: string;
  Layer?: MpElement[];
  Ordner?: MpElement[];
  children?: { id: string }[];
};

type MpTree = {
  type?: string;
  validLayerTypesAutoTree?: string[];
  layerIDsToIgnore?: string[];
  metaIDsToIgnore?: string[];
};

export type MpConfig = {
  portalConfig?: { tree?: MpTree; [key: string]: unknown };
  layerConfig?: {
    baselayer?: { elements: MpElement[] };
    subjectlayer?: { elements: MpElement[] };
  };
  Portalconfig?: { [key: string]: unknown };
  Themenconfig?: { Hintergrundkarten?: MpElement; Fachdaten?: MpElement };
};

/** one layer as the portal's theme tree shows it */
export type MpEntry = {
  id: string;
  title: string;
  /** folders from the outside in */
  path: string[];
  /** more than one when the portal draws several as one */
  members: MpLayer[];
  missing: string[];
};

const inFormat3 = (element: MpElement): MpElement => ({
  ...element,
  ...(element.Titel ? { name: element.Titel } : {}),
  ...(element.Layer || element.Ordner
    ? {
        type: "folder",
        elements: [
          ...(element.Layer ?? []),
          ...(element.Ordner ?? []).map(inFormat3),
        ],
      }
    : {}),
});

const translated: Record<string, string> = {
  "common:modules.layerTree.subjectData3D": "3D-Daten",
};
const folderName = (name: string | undefined): string =>
  (translated[name ?? ""] ?? name ?? "").replace(/<[^>]+>/g, "").trim();

export const plainText = (text: string | undefined): string =>
  (text ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const collect = (
  elements: MpElement[],
  services: Map<string, MpLayer>,
  path: string[] = []
): MpEntry[] =>
  elements.flatMap((element): MpEntry[] => {
    if (element.type === "folder") {
      return collect(element.elements ?? [], services, [
        ...path,
        folderName(element.name),
      ]);
    }
    if (element.type === "group") {
      const inner = collect(element.elements ?? [], services, path);
      return [
        {
          id: inner.map((entry) => entry.id).join("-"),
          title: plainText(element.name) || inner[0]?.title,
          path,
          members: inner.flatMap((entry) => entry.members),
          missing: inner.flatMap((entry) => entry.missing),
        },
      ];
    }
    const ids = [element.id ?? []].flat();
    const single = ids.length === 1;
    const members: MpLayer[] = [];
    const missing: string[] = [];
    ids.forEach((id) => {
      const known = services.get(id);
      if (single && (known || element.url)) {
        // what the portal says about the layer wins over the services list
        const {
          id: _,
          type: __,
          elements: ___,
          children: ____,
          ...own
        } = element;
        members.push({ ...known, ...own, id } as MpLayer);
      } else if (known) {
        members.push(known);
      } else {
        missing.push(id);
      }
    });
    return [
      {
        id: ids.join("-"),
        title: plainText(element.name) || plainText(members[0]?.name),
        path,
        members,
        missing,
      },
    ];
  });

/**
 * A portal with the tree type "auto" names no layers at all: its tree is every
 * entry of the services list that has a dataset, filed by the open data
 * category, minus what the config excludes. The services list has no order a
 * reader could use, so categories and data sets come by name.
 */
const collectAuto = (services: MpLayer[], tree: MpTree): MpEntry[] => {
  const valid = new Set(
    (tree.validLayerTypesAutoTree ?? ["WMS"]).map((type) => type.toUpperCase())
  );
  const ignoredLayers = new Set(tree.layerIDsToIgnore);
  const ignoredDatasets = new Set(tree.metaIDsToIgnore);
  const entries = services.flatMap((layer): MpEntry[] => {
    const dataset = layer.datasets?.[0];
    const category = [dataset?.kategorie_opendata ?? []].flat()[0];
    if (
      !dataset ||
      !category ||
      !valid.has((layer.typ ?? "").toUpperCase()) ||
      ignoredLayers.has(layer.id) ||
      (dataset.md_id && ignoredDatasets.has(dataset.md_id))
    ) {
      return [];
    }
    return [
      {
        id: layer.id,
        title: plainText(layer.name),
        path: [category, plainText(dataset.md_name)].filter(Boolean),
        members: [layer],
        missing: [],
      },
    ];
  });
  const german = new Intl.Collator("de", { numeric: true });
  return entries.sort((a, b) =>
    german.compare(a.path.join("\n"), b.path.join("\n"))
  );
};

export const readEntries = (
  config: MpConfig,
  services: MpLayer[]
): { background: MpEntry[]; subject: MpEntry[] } => {
  const byId = new Map(services.map((layer) => [layer.id, layer]));
  const format2 = config.Themenconfig;
  const background = format2
    ? inFormat3(format2.Hintergrundkarten ?? {}).elements ?? []
    : config.layerConfig?.baselayer?.elements ?? [];
  const subject = format2
    ? inFormat3(format2.Fachdaten ?? {}).elements ?? []
    : config.layerConfig?.subjectlayer?.elements ?? [];
  const tree = config.portalConfig?.tree;
  const written = collect(subject, byId);
  const named = new Set(
    written.flatMap((entry) => entry.members.map((m) => m.id))
  );
  return {
    background: collect(background, byId),
    subject:
      tree?.type === "auto"
        ? [
            ...written,
            ...collectAuto(services, tree).filter(({ id }) => !named.has(id)),
          ]
        : written,
  };
};
