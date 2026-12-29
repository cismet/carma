import type { FeatureInfoRecord } from "./featureInfoResponse";
import type { FeatureInfoProperties } from "./contracts/feature-info/feature-info";

/**
 * Which attributes of an object the info box shows, and under which label.
 * This is the way to make a layer queryable without writing a function for it:
 * a catalog entry names it in the keyword
 * `carmaConf://infoAttributes:<"all" or this as JSON>`.
 */
export type InfoAttribute = {
  name: string;
  /** the service's attribute is found by a part of its name */
  condition?: "contains" | "startsWith" | "endsWith";
  prefix?: string;
  suffix?: string;
};
export type InfoAttributes = "all" | Record<string, string | InfoAttribute>;

export type InfoRow = { label: string; value: string };

/** attributes that say something to the database, not to a reader */
const TECHNICAL =
  /^(objectid(_\d+)?|fid|gid|ogc_fid|globalid|boundedby|shape.*|shp.*|geom.*|the_geom|geometry|se_anno_cad_data|classify\.pixelvalue|gml_id|(red|green|blue|alpha)_band|palette_index)$/i;

const NAME_LIKE =
  /^(name|titel|title|bezeichnung|objektname|standort)$|name$|bezeichnung|^(name|titel)/i;

const EMPTY = /^(null|nodata|<null>|-|)$/i;

const MAX_TITLE_LENGTH = 90;

export const parseInfoAttributes = (
  text: string | undefined
): InfoAttributes | undefined => {
  const value = text?.trim();
  if (!value) {
    return undefined;
  }
  if (value === "all") {
    return "all";
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as InfoAttributes)
      : undefined;
  } catch {
    return undefined;
  }
};

const readableLabel = (attribute: string): string => {
  const words = attribute.replace(/_+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** ISO dates and booleans as a German reader writes them */
const readableValue = (value: string): string => {
  const date = value.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/
  );
  if (date) {
    const [, year, month, day, hour, minute] = date;
    const time =
      hour && `${hour}${minute}` !== "0000" ? `, ${hour}:${minute} Uhr` : "";
    return `${day}.${month}.${year}${time}`;
  }
  if (/^true$/i.test(value)) return "Ja";
  if (/^false$/i.test(value)) return "Nein";
  return value;
};

const findValue = (
  record: FeatureInfoRecord,
  attribute: string,
  condition?: InfoAttribute["condition"]
): string | undefined => {
  const wanted = attribute.toLowerCase();
  const key = Object.keys(record).find((candidate) => {
    const name = candidate.toLowerCase();
    switch (condition) {
      case "contains":
        return name.includes(wanted);
      case "startsWith":
        return name.startsWith(wanted);
      case "endsWith":
        return name.endsWith(wanted);
      default:
        return name === wanted;
    }
  });
  return key === undefined ? undefined : record[key];
};

export const infoRowsOf = (
  record: FeatureInfoRecord,
  attributes: InfoAttributes
): InfoRow[] => {
  if (attributes === "all") {
    return Object.entries(record)
      .filter(([key, value]) => !TECHNICAL.test(key) && !EMPTY.test(value))
      .map(([key, value]) => ({
        label: readableLabel(key),
        value: readableValue(value),
      }));
  }
  return Object.entries(attributes).flatMap(([attribute, target]) => {
    const {
      name,
      condition,
      prefix = "",
      suffix = "",
    }: InfoAttribute = typeof target === "string" ? { name: target } : target;
    // "street|number" puts several attributes into one row
    const value = attribute
      .split("|")
      .map((part) => findValue(record, part.trim(), condition))
      .filter((part): part is string => !!part && !EMPTY.test(part))
      .map(readableValue)
      .join(" ");
    return value === ""
      ? []
      : [{ label: name, value: prefix + value + suffix }];
  });
};

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const isWebAddress = (value: string): boolean =>
  /^https?:\/\/[^\s"<>]+$/i.test(value);

/** some services wrap an address into the html of a link themselves */
const linkOf = (value: string): { url: string; text: string } | undefined => {
  const [, address, content] =
    value
      .trim()
      .match(/^<a\s[^>]*?href\s*=\s*["']?([^"'\s>]+)[^>]*>(.*)<\/a>$/is) ?? [];
  const url = (address ?? value).trim().replace(/&amp;/g, "&");
  const text = content?.replace(/<[^>]*>/g, "").trim();
  return isWebAddress(url)
    ? { url, text: text && !isWebAddress(text) ? text : "Link öffnen" }
    : undefined;
};

/** the values come from a foreign service: escaped, and only http(s) links */
const valueToHtml = (value: string): string => {
  const link = linkOf(value);
  return link
    ? `<a href="${escapeHtml(
        link.url
      )}" target="_blank" rel="noopener noreferrer">${escapeHtml(
        link.text
      )}</a>`
    : escapeHtml(value);
};

const rowsToHtml = (rows: InfoRow[]): string =>
  `<html><div style="max-height:min(40vh,320px);overflow-y:auto"><table style="width:100%;font-size:13px;line-height:1.35;font-weight:400;border-collapse:collapse"><tbody>${rows
    .map(
      ({ label, value }) =>
        `<tr style="border-top:1px solid rgba(0,0,0,0.08)"><td style="padding:3px 10px 3px 0;vertical-align:top;width:40%;color:#5c6670">${escapeHtml(
          label
        )}</td><td style="padding:3px 0;vertical-align:top;overflow-wrap:anywhere">${valueToHtml(
          value
        )}</td></tr>`
    )
    .join("")}</tbody></table></div></html>`;

/**
 * One object as an info box: what it is called on top, everything else as a
 * table. Undefined when the service sent nothing worth showing.
 */
export const recordToInfo = (
  record: FeatureInfoRecord,
  attributes: InfoAttributes,
  layerTitle: string
): FeatureInfoProperties | undefined => {
  const rows = infoRowsOf(record, attributes);
  if (rows.length === 0) {
    return undefined;
  }
  const titleRow = rows.find(
    ({ label, value }) =>
      NAME_LIKE.test(label) &&
      value.length <= MAX_TITLE_LENGTH &&
      /\p{L}/u.test(value) &&
      !linkOf(value)
  );
  const rest = rows.filter((row) => row !== titleRow);
  return {
    header: layerTitle,
    title: titleRow?.value ?? layerTitle,
    ...(rest.length > 0 ? { additionalInfo: rowsToHtml(rest) } : {}),
    sourceProps: record,
  };
};
