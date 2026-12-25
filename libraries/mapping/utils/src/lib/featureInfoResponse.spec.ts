// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { infoRowsOf, parseInfoAttributes, recordToInfo } from "./attributeInfo";
import { parseFeatureInfoResponse } from "./featureInfoResponse";

/** shortened answers of public services, one per kind of server */
const DEEGREE = `<?xml version='1.0' encoding='UTF-8'?>
<FeatureCollection xmlns="http://www.opengis.net/wfs" xmlns:gml="http://www.opengis.net/gml">
  <gml:boundedBy><gml:Box srsName="EPSG:25832"><gml:coordinates>979432.562,6995923.587 981409.886,6997966.954</gml:coordinates></gml:Box></gml:boundedBy>
  <gml:featureMember>
    <app:quartiere xmlns:app="http://www.deegree.org/app" fid="APP_QUARTIERE_2">
      <app:qid_2022>11102</app:qid_2022>
      <app:q_name>Altstadt</app:q_name>
    </app:quartiere>
  </gml:featureMember>
</FeatureCollection>`;

const DEEGREE_EMPTY = `<?xml version='1.0' encoding='UTF-8'?>
<FeatureCollection xmlns="http://www.opengis.net/wfs" xmlns:gml="http://www.opengis.net/gml">
  <gml:boundedBy><gml:null>missing</gml:null></gml:boundedBy>
</FeatureCollection>`;

const ARCGIS = `<?xml version="1.0" encoding="UTF-8"?>
<FeatureInfoResponse xmlns="http://www.esri.com/wms" xmlns:esri_wms="http://www.esri.com/wms">
	<FIELDS OBJECTID="46209" Shape="Polyline" Shape_Length="249,998257" Häufigkeit="1" UJAHR="2025"/>
	<FIELDS OBJECTID="46310" Shape="Polyline" Shape_Length="155,160995" Häufigkeit="1" UJAHR="2025"/>
</FeatureInfoResponse>`;

const GEOSERVER_RASTER = `{"type":"FeatureCollection","features":[{"type":"Feature","id":"","geometry":null,"properties":{"RED_BAND":212,"GREEN_BAND":184,"BLUE_BAND":176}}],"crs":null}`;

const MAPSERVER = `<?xml version="1.0" encoding="UTF-8"?>
<msGMLOutput xmlns:gml="http://www.opengis.net/gml">
	<k7_uhk_data_layer>
	<gml:name>Urbane Habitatkomplexe (UHK)</gml:name>
		<k7_uhk_data_feature>
			<gml:boundedBy><gml:Box srsName="EPSG:3857"><gml:coordinates>872586.2,6105279.0 874778.7,6107047.1</gml:coordinates></gml:Box></gml:boundedBy>
			<objectid>38</objectid>
			<ha>81.5858040318</ha>
			<wald></wald>
			<fliessgewaesser>gering</fliessgewaesser>
		</k7_uhk_data_feature>
	</k7_uhk_data_layer>
</msGMLOutput>`;

const HTML = `
<html><head><title>Attributinformationen</title></head><body>
  <div id="table"><table><tbody>
<tr><td style="font-weight: bold;">Statistische Baublöcke der Stadtgemeinde Bremen</td><td></td></tr>
<tr><td>Baublocknummer</td><td>111126</td></tr>
<tr><td>Stand</td><td>2023</td></tr>
<tr><td style="font-weight: bold;">Statistische Baublöcke der Stadtgemeinde Bremen</td><td></td></tr>
<tr><td>Baublocknummer</td><td>111073</td></tr>
<tr><td>Stand</td><td>2023</td></tr>
  </tbody></table></div>
</body></html>`;

const SERVICE_EXCEPTION = `<?xml version='1.0' encoding="UTF-8" standalone="no" ?>
<ServiceExceptionReport version="1.1.1">
<ServiceException code="LayerNotDefined">
msWMSFeatureInfo(): WMS server error.
</ServiceException>
</ServiceExceptionReport>`;

describe("parseFeatureInfoResponse", () => {
  it.each([
    ["deegree", DEEGREE, [{ qid_2022: "11102", q_name: "Altstadt" }]],
    [
      "MapServer",
      MAPSERVER,
      [{ objectid: "38", ha: "81.5858040318", fliessgewaesser: "gering" }],
    ],
    [
      "html with several objects in one table",
      HTML,
      [
        { Baublocknummer: "111126", Stand: "2023" },
        { Baublocknummer: "111073", Stand: "2023" },
      ],
    ],
  ])("reads %s", (_, text, records) => {
    expect(parseFeatureInfoResponse(text)).toEqual(records);
  });

  it("reads MapServer elements named after a label with blanks", () => {
    expect(
      parseFeatureInfoResponse(`<?xml version="1.0" encoding="UTF-8"?>
<msGMLOutput xmlns:gml="http://www.opengis.net/gml">
  <featureinfo_layer>
    <gml:name>Landbedeckung</gml:name>
    <featureinfo_feature>
      <gml:boundedBy><gml:Box srsName="EPSG:3857"><gml:coordinates>1,2 3,4</gml:coordinates></gml:Box></gml:boundedBy>
      <Klasse>8</Klasse>
      <Wert der Richtigkeit>90.8</Wert der Richtigkeit>
      <Art>Wald & Wiese</Art>
    </featureinfo_feature>
  </featureinfo_layer>
</msGMLOutput>`)
    ).toEqual([
      { Klasse: "8", "Wert der Richtigkeit": "90.8", Art: "Wald & Wiese" },
    ]);
  });

  it("reads ArcGIS, one record per FIELDS element", () => {
    expect(
      parseFeatureInfoResponse(ARCGIS).map((record) =>
        infoRowsOf(record, "all")
      )
    ).toEqual([
      [
        { label: "Häufigkeit", value: "1" },
        { label: "UJAHR", value: "2025" },
      ],
      [
        { label: "Häufigkeit", value: "1" },
        { label: "UJAHR", value: "2025" },
      ],
    ]);
  });

  it.each([
    ["an empty collection", DEEGREE_EMPTY],
    ["an error report", SERVICE_EXCEPTION],
    ["an empty answer", ""],
    ["broken json", "{"],
  ])("finds nothing in %s", (_, text) => {
    expect(parseFeatureInfoResponse(text)).toEqual([]);
  });
});

describe("recordToInfo", () => {
  it("puts the name on top and the rest into the table", () => {
    const [record] = parseFeatureInfoResponse(DEEGREE);
    const info = recordToInfo(record, "all", "Quartiere");
    expect(info).toMatchObject({ header: "Quartiere", title: "Altstadt" });
    expect(info?.additionalInfo).toContain("11102");
  });

  it("uses the labels the portal gives the attributes", () => {
    const attributes = parseInfoAttributes(
      '{"q_name":"Quartier","qid_2022":{"name":"Kennung","prefix":"Nr. "}}'
    );
    expect(
      infoRowsOf(parseFeatureInfoResponse(DEEGREE)[0], attributes ?? "all")
    ).toEqual([
      { label: "Quartier", value: "Altstadt" },
      { label: "Kennung", value: "Nr. 11102" },
    ]);
  });

  it("has nothing to show for the colours of a picture", () => {
    const [record] = parseFeatureInfoResponse(GEOSERVER_RASTER);
    expect(recordToInfo(record, "all", "Plan")).toBeUndefined();
  });

  it("keeps a link the service wrote as html, but only to the web", () => {
    const info = recordToInfo(
      {
        rechner:
          '<a href="https://example.org/?a=1&b=2" onclick="alert(1)" target="_blank"><b>Rechner</b></a>',
        falle: '<a href="javascript:alert(1)">Klick</a>',
      },
      "all",
      "Layer"
    );
    expect(info?.additionalInfo).toContain(
      '<a href="https://example.org/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">Rechner</a>'
    );
    expect(info?.additionalInfo).not.toContain('href="javascript');
    expect(info?.additionalInfo).not.toContain("onclick");
  });

  it("escapes what the service sends", () => {
    const info = recordToInfo(
      {
        name: "A",
        text: '<img src=x onerror="alert(1)">',
        url: "javascript:alert(1)",
      },
      "all",
      "Layer"
    );
    expect(info?.additionalInfo).not.toContain("<img");
    expect(info?.additionalInfo).not.toContain("href");
  });
});
