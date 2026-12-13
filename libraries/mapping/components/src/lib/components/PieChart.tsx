import { lazy, Suspense } from "react";

// chart.js is loaded when a chart is shown, see PieChartDoughnut
const PieChartDoughnut = lazy(() => import("./PieChartDoughnut"));

type ChartDataItem = [string, number];

interface PieChartProps {
  data: ChartDataItem[];
  colors: (string | undefined)[];
  title?: string;
}

export const PieChart = ({
  data,
  colors,
  title = "Verteilung",
}: PieChartProps) => {
  const labels = data.map((data) => {
    return data[0];
  });

  const values = data.map((data) => {
    return data[1];
  });

  return (
    <td
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignContent: "center",
        justifyContent: "center",
      }}
    >
      <div style={{ width: "100%", maxWidth: 350 }}>
        <Suspense fallback={null}>
          <PieChartDoughnut
            labels={labels}
            values={values}
            colors={colors}
            title={title}
          />
        </Suspense>
      </div>
    </td>
  );
};
