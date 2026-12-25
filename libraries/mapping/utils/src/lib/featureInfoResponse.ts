/**
 * Reads the answers WMS servers give to GetFeatureInfo. Every server has its
 * own dialect; whatever it is, the result is one flat record per object, with
 * the attribute names as the service calls them and without namespace prefix.
 */
export type FeatureInfoRecord = Record<string, string>;

const GML_NAMESPACE = /^http:\/\/www\.opengis\.net\/gml/;

const localName = (node: Element): string =>
  node.localName || node.nodeName.replace(/^.*:/, "");

const textOf = (node: Element): string =>
  (node.textContent ?? "").replace(/\s+/g, " ").trim();

const isGeometry = (node: Element): boolean =>
  GML_NAMESPACE.test(node.namespaceURI ?? "") ||
  Array.from(node.children).some((child) =>
    GML_NAMESPACE.test(child.namespaceURI ?? "")
  );

const collectLeaves = (
  node: Element,
  record: FeatureInfoRecord
): FeatureInfoRecord => {
  for (const child of Array.from(node.children)) {
    if (isGeometry(child)) {
      continue;
    }
    if (child.children.length > 0) {
      collectLeaves(child, record);
      continue;
    }
    const value = textOf(child);
    const key = localName(child);
    if (value !== "" && !(key in record)) {
      record[key] = value;
    }
  }
  return record;
};

const attributesOf = (node: Element): FeatureInfoRecord => {
  const record: FeatureInfoRecord = {};
  for (const attribute of Array.from(node.attributes)) {
    const value = attribute.value.trim();
    if (value !== "" && !attribute.name.startsWith("xmlns")) {
      record[attribute.name] = value;
    }
  }
  return record;
};

const byLocalName = (
  doc: Document,
  matches: (name: string) => boolean
): Element[] =>
  Array.from(doc.getElementsByTagName("*")).filter((node) =>
    matches(localName(node))
  );

const isFilled = (record: FeatureInfoRecord): boolean =>
  Object.keys(record).length > 0;

const TAG_NAME = /^[\p{L}_][\p{L}\p{N}._:-]*\/?$/u;

/**
 * MapServer names its elements after the labels of the service, blanks and all
 * (`<Wert der Richtigkeit>`), which no XML parser accepts. Gives such elements
 * a valid name and remembers the label.
 */
const repairXml = (
  text: string
): { xml: string; labels: Map<string, string> } => {
  const labels = new Map<string, string>();
  const xml = text
    .replace(/&(?![a-z]+;|#x?[0-9a-f]+;)/gi, "&amp;")
    .replace(/<(\/?)([^<>!?"'=]+)>/g, (tag, slash: string, label: string) => {
      const name = label.trim();
      if (TAG_NAME.test(name)) {
        return tag;
      }
      const valid = `_${name.replace(/[^\p{L}\p{N}]/gu, "_")}`;
      labels.set(valid, name);
      return `<${slash}${valid}>`;
    });
  return { xml, labels };
};

const parseXml = (text: string, repaired = false): FeatureInfoRecord[] => {
  const doc = new DOMParser().parseFromString(text, "text/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) {
    if (repaired) {
      return [];
    }
    const { xml, labels } = repairXml(text);
    return parseXml(xml, true).map((record) =>
      Object.fromEntries(
        Object.entries(record).map(([key, value]) => [
          labels.get(key) ?? key,
          value,
        ])
      )
    );
  }

  // ArcGIS: <FIELDS name="value" ... />, one element per object
  const fields = byLocalName(doc, (name) => name === "FIELDS");
  if (fields.length > 0) {
    return fields.map(attributesOf).filter(isFilled);
  }

  // deegree, GeoServer and everything else that answers in GML
  const members = byLocalName(
    doc,
    (name) =>
      name === "featureMember" || name === "featureMembers" || name === "member"
  );
  if (members.length > 0) {
    return members
      .flatMap((member) => Array.from(member.children))
      .map((feature) => collectLeaves(feature, {}))
      .filter(isFilled);
  }

  // MapServer: <msGMLOutput><x_layer><x_feature>
  return byLocalName(doc, (name) => name.endsWith("_feature"))
    .map((feature) => collectLeaves(feature, {}))
    .filter(isFilled);
};

const parseJson = (text: string): FeatureInfoRecord[] => {
  try {
    const answer = JSON.parse(text) as {
      features?: { properties?: Record<string, unknown> | null }[];
    };
    return (answer.features ?? [])
      .map(({ properties }) => {
        const record: FeatureInfoRecord = {};
        Object.entries(properties ?? {}).forEach(([key, value]) => {
          if (value !== null && value !== "" && typeof value !== "object") {
            record[key] = String(value);
          }
        });
        return record;
      })
      .filter(isFilled);
  } catch {
    return [];
  }
};

const rowsOf = (table: HTMLTableElement): string[][] =>
  Array.from(table.rows)
    .map((row) => Array.from(row.cells).map(textOf))
    .filter((cells) => cells.some((cell) => cell !== ""));

/**
 * Html answers are pages made for people. Their tables come in two shapes: a
 * label next to its value, where a label that comes again starts the next
 * object, or a head row with one object per row below it.
 */
const parseHtmlTables = (text: string): FeatureInfoRecord[] => {
  const doc = new DOMParser().parseFromString(text, "text/html");
  const fromLabels: FeatureInfoRecord[] = [{}];
  const fromRows: FeatureInfoRecord[] = [];

  doc.querySelectorAll("table").forEach((table) => {
    if (table.querySelector("table")) {
      // a layout table; the ones inside carry the content
      return;
    }
    const hasHeadRow =
      table.rows.length > 1 &&
      Array.from(table.rows[0].cells).length > 1 &&
      Array.from(table.rows[0].cells).every((cell) => cell.tagName === "TH");
    const rows = rowsOf(table);
    if (hasHeadRow) {
      const [head, ...body] = rows;
      body.forEach((cells) => {
        const record: FeatureInfoRecord = {};
        cells.forEach((cell, index) => {
          if (cell !== "" && head[index]) {
            record[head[index]] = cell;
          }
        });
        if (isFilled(record)) {
          fromRows.push(record);
        }
      });
      return;
    }
    rows.forEach((cells) => {
      const [label, value] = cells;
      const key = label?.replace(/:\s*$/, "");
      if (cells.length !== 2 || !key || !value) {
        return;
      }
      if (key in fromLabels[fromLabels.length - 1]) {
        fromLabels.push({});
      }
      fromLabels[fromLabels.length - 1][key] = value;
    });
  });

  return [...fromLabels, ...fromRows].filter(isFilled);
};

export const parseFeatureInfoResponse = (text: string): FeatureInfoRecord[] => {
  const start = text.trimStart();
  if (start.startsWith("{")) {
    return parseJson(start);
  }
  if (/<html[\s>]/i.test(start.slice(0, 5000)) || /<table[\s>]/i.test(start)) {
    return parseHtmlTables(start);
  }
  return parseXml(start);
};
