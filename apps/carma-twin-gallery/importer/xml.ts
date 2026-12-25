/**
 * Just enough XML for capabilities documents: elements, attributes, text.
 * Names come without namespace prefix. The files are up to several megabytes,
 * so this walks the text once instead of building a full DOM.
 */
export type XmlNode = {
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  text: string;
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const decode = (text: string): string =>
  text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, entity: string) => {
    if (entity.startsWith("#")) {
      const code = /^#x/i.test(entity)
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[entity] ?? whole;
  });

const localName = (name: string): string => name.replace(/^.*:/, "");

const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>[]*(?:\[[\s\S]*?\]\s*)?>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:"[^"]*"|'[^']*'|[^"'>])*?)(\/?)>|([^<]+)/g;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export const parseXml = (source: string): XmlNode => {
  const root: XmlNode = { name: "", attributes: {}, children: [], text: "" };
  const stack: XmlNode[] = [root];
  for (const token of source.matchAll(TOKEN)) {
    const [, cdata, closing, opening, attributes, selfClosing, text] = token;
    const current = stack[stack.length - 1];
    if (cdata !== undefined) {
      current.text += cdata;
    } else if (text !== undefined) {
      current.text += decode(text);
    } else if (opening !== undefined) {
      const node: XmlNode = {
        name: localName(opening),
        attributes: {},
        children: [],
        text: "",
      };
      for (const [, key, double, single] of (attributes ?? "").matchAll(
        ATTRIBUTE
      )) {
        node.attributes[localName(key)] = decode(double ?? single ?? "");
      }
      current.children.push(node);
      if (!selfClosing) {
        stack.push(node);
      }
    } else if (closing !== undefined && stack.length > 1) {
      stack.pop();
    }
  }
  return root;
};

export const child = (
  node: XmlNode | undefined,
  name: string
): XmlNode | undefined => node?.children.find((c) => c.name === name);

export const children = (node: XmlNode | undefined, name: string): XmlNode[] =>
  node?.children.filter((c) => c.name === name) ?? [];

export const textOf = (node: XmlNode | undefined): string =>
  node?.text.replace(/\s+/g, " ").trim() ?? "";
