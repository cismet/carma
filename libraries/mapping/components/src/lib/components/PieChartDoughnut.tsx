import { Doughnut } from "react-chartjs-2";
import "chart.js/auto";

/**
 * The chart itself, with chart.js (a quarter megabyte). Kept in a module of
 * its own so `PieChart` loads it when a chart is shown, not with every app
 * that imports this library.
 */
const PieChartDoughnut = ({
  labels,
  values,
  colors,
  title,
}: {
  labels: string[];
  values: number[];
  colors: (string | undefined)[];
  title: string;
}) => (
  <Doughnut
    data={{
      labels,
      datasets: [{ data: values, backgroundColor: colors }],
    }}
    options={{
      plugins: {
        legend: {
          display: false,
        },
        tooltip: {
          displayColors: false,
          callbacks: {
            title: function () {
              return "";
            },
            label: function (context) {
              return `${context.label}: ${context.formattedValue}`;
            },
          },
        },
        title: {
          display: true,
          text: title,
          font: {
            weight: "bold",
            size: 20,
          },
          color: "black",
        },
      },
    }}
  />
);

export default PieChartDoughnut;
