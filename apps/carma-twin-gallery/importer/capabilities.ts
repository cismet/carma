import { child, children, parseXml, textOf, type XmlNode } from "./xml.ts";

export type WmsLayer = {
  name: string;
  title: string;
  abstract: string;
  queryable: boolean;
  /** scale denominators as the service states them */
  minScale?: number;
  maxScale?: number;
  legendUrl?: string;
  /** the record of the metadata catalog, as a page or as XML */
  metadataUrl?: string;
  /** west, south, east, north in degrees */
  bounds?: [number, number, number, number];
};

export type WmsService = {
  title: string;
  abstract: string;
  /** who runs the service, as it says itself */
  organization: string;
  infoFormats: string[];
  webMercator: boolean;
  layers: Map<string, WmsLayer>;
};

const onlineResource = (node: XmlNode | undefined): string | undefined =>
  child(node, "OnlineResource")?.attributes.href;

const number = (node: XmlNode | undefined): number | undefined => {
  const value = Number.parseFloat(textOf(node));
  return Number.isFinite(value) && value > 0 ? value : undefined;
};

const boundsOf = (node: XmlNode): WmsLayer["bounds"] => {
  // 1.3.0 has elements, 1.1.1 has attributes
  const box = child(node, "EX_GeographicBoundingBox");
  const { attributes } = child(node, "LatLonBoundingBox") ?? {};
  const bounds = box
    ? [
        "westBoundLongitude",
        "southBoundLatitude",
        "eastBoundLongitude",
        "northBoundLatitude",
      ].map((name) => Number.parseFloat(textOf(child(box, name))))
    : [attributes?.minx, attributes?.miny, attributes?.maxx, attributes?.maxy]
        // an attribute that is missing is no zero
        .map((value) => Number.parseFloat(value ?? ""));
  return bounds.every(Number.isFinite)
    ? (bounds as WmsLayer["bounds"])
    : undefined;
};

export const parseCapabilities = (source: string): WmsService | undefined => {
  const document = parseXml(source);
  const root =
    child(document, "WMS_Capabilities") ??
    child(document, "WMT_MS_Capabilities");
  const capability = child(root, "Capability");
  if (!capability) {
    return undefined;
  }
  const service = child(root, "Service");
  const layers = new Map<string, WmsLayer>();
  let webMercator = false;

  const walk = (node: XmlNode, inherited: Partial<WmsLayer>) => {
    if (
      [...children(node, "CRS"), ...children(node, "SRS")].some((crs) =>
        /EPSG:(3857|900913|102100)\b/.test(crs.text)
      )
    ) {
      webMercator = true;
    }
    const own: Partial<WmsLayer> = {
      queryable:
        node.attributes.queryable === undefined
          ? inherited.queryable
          : node.attributes.queryable === "1",
      minScale:
        number(child(node, "MinScaleDenominator")) ?? inherited.minScale,
      maxScale:
        number(child(node, "MaxScaleDenominator")) ?? inherited.maxScale,
      bounds: boundsOf(node) ?? inherited.bounds,
    };
    const name = textOf(child(node, "Name"));
    const inner = children(node, "Layer");
    if (name) {
      layers.set(name, {
        name,
        title: textOf(child(node, "Title")),
        abstract: textOf(child(node, "Abstract")),
        queryable: own.queryable ?? false,
        minScale: own.minScale,
        maxScale: own.maxScale,
        bounds: own.bounds,
        legendUrl: onlineResource(child(child(node, "Style"), "LegendURL")),
        metadataUrl: onlineResource(child(node, "MetadataURL")),
      });
    }
    inner.forEach((layer) => walk(layer, own));
  };
  children(capability, "Layer").forEach((layer) => walk(layer, {}));

  return {
    title: textOf(child(service, "Title")),
    abstract: textOf(child(service, "Abstract")),
    organization: textOf(
      child(
        child(child(service, "ContactInformation"), "ContactPersonPrimary"),
        "ContactOrganization"
      )
    ),
    infoFormats: children(
      child(child(capability, "Request"), "GetFeatureInfo"),
      "Format"
    ).map(textOf),
    webMercator,
    layers,
  };
};
