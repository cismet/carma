import type { EnvirometricsLegendEntry } from "../types";

/** relative luminance below which text on the colour goes white */
const DARK_LUMINANCE = 0.5;

/** whether a #rrggbb colour is dark, by its perceived brightness */
export const isDarkColor = (hex: string): boolean => {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return false;
  const [r, g, b] = match.slice(1).map((part) => parseInt(part, 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b < DARK_LUMINANCE;
};

/** the colour classes of the model values as one row of coloured cells */
export const Legend = ({ legendObjects = [] }: { legendObjects?: EnvirometricsLegendEntry[] }) => (
  <table style={{ width: "100%" }}>
    <tbody>
      <tr>
        {legendObjects.map((item) => (
          <td
            key={"legend-for-" + item.title}
            style={{
              textAlign: "center",
              verticalAlign: "top",
              background: item.bg,
              color: isDarkColor(item.bg) ? "white" : "black",
              paddingLeft: "3px",
              paddingTop: "0px",
              paddingBottom: "0px",
            }}
          >
            <div>{item.title}</div>
          </td>
        ))}
      </tr>
    </tbody>
  </table>
);

export default Legend;
