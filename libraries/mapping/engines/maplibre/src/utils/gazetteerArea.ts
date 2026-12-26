import type { MultiPolygon, Polygon } from "geojson";

// Gazetteer coordinates are in EPSG:3857 metres. One MapLibre Mercator unit
// spans the full width of that projection.
const WORLD_WIDTH = 2 * Math.PI * 6378137;
const SIZE = 2048;
const BORDER = 32;

export const drawGazetteerArea = (geometry: Polygon | MultiPolygon) => {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const polygon of polygons) {
    for (const [x, y] of polygon[0] ?? []) {
      west = Math.min(west, x);
      south = Math.min(south, y);
      east = Math.max(east, x);
      north = Math.max(north, y);
    }
  }
  if (!(east > west && north > south)) return null;

  const scale = (SIZE - 2 * BORDER) / Math.max(east - west, north - south);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((east - west) * scale) + 2 * BORDER;
  canvas.height = Math.ceil((north - south) * scale) + 2 * BORDER;
  const context = canvas.getContext("2d");
  if (!context) return null;
  west -= BORDER / scale;
  north += BORDER / scale;
  for (const polygon of polygons) {
    context.beginPath();
    for (const ring of polygon) {
      for (const [x, y] of ring) {
        context.lineTo((x - west) * scale, (north - y) * scale);
      }
      context.closePath();
    }
    context.fill("evenodd");
  }

  const x = 0.5 + west / WORLD_WIDTH;
  const y = 0.5 - north / WORLD_WIDTH;
  const extent: [number, number, number, number] = [
    x,
    y,
    x + canvas.width / scale / WORLD_WIDTH,
    y + canvas.height / scale / WORLD_WIDTH,
  ];
  return { canvas, extent };
};
