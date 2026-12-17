import { useContext } from "react";
import { Button, Form } from "react-bootstrap";
import { ResponsiveTopicMapContext } from "react-cismap/contexts/ResponsiveTopicMapContextProvider";
import { PieChart } from "@carma-mapping/components";
import type { LeerstandFeatureCollection } from "../types/leerstand";
import type { Lookups } from "../types/lookups";
import type { LeerstandFilter } from "../helper/filter";
import { DEFAULT_FILTER } from "../helper/filter";
import { leerstandStatus, STATUS_ORDER, STATUS_STYLE } from "../helper/status";

const groupLabelStyle = {
  display: "inline-block",
  maxWidth: "100%",
  marginBottom: "5px",
  fontWeight: 700,
};

interface FilterUIProps {
  filter: LeerstandFilter;
  onFilterChange: (filter: LeerstandFilter) => void;
  filtered?: LeerstandFeatureCollection;
  lookups?: Lookups;
}

const StatusPieChart = ({
  filtered,
}: {
  filtered?: LeerstandFeatureCollection;
}) => {
  if (!filtered) return null;
  const counts = new Map(STATUS_ORDER.map((s) => [s, 0]));
  for (const f of filtered.features) {
    const s = leerstandStatus(f.properties.nachnutzung_anlass_key);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  const shown = STATUS_ORDER.filter((s) => (counts.get(s) ?? 0) > 0);
  return (
    <PieChart
      data={shown.map((s) => [STATUS_STYLE[s].label, counts.get(s) ?? 0])}
      colors={shown.map((s) => STATUS_STYLE[s].fill)}
    />
  );
};

export const FilterUI = ({
  filter,
  onFilterChange,
  filtered,
  lookups,
}: FilterUIProps) => {
  const { windowSize } = useContext(ResponsiveTopicMapContext) as {
    windowSize?: { width: number };
  };
  const wide = (windowSize?.width ?? 500) >= 995;
  const pieChart = <StatusPieChart filtered={filtered} />;

  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  return (
    <div>
      <table border={0} width="100%">
        <tbody>
          <tr>
            <td valign="top" style={{ width: "330px" }}>
              <Form>
                <div style={groupLabelStyle}>Status</div>
                {STATUS_ORDER.map((s) => (
                  <Form.Check
                    key={s}
                    type="checkbox"
                    id={`filter.status.${s}`}
                    checked={filter.status.includes(s)}
                    onChange={() =>
                      onFilterChange({
                        ...filter,
                        status: toggle(filter.status, s),
                      })
                    }
                    label={STATUS_STYLE[s].label}
                  />
                ))}
                <br />

                {lookups && lookups.flaeche.length > 0 && (
                  <>
                    <div style={groupLabelStyle}>Flächengröße</div>
                    {lookups.flaeche.map((f) => (
                      <Form.Check
                        key={f.id}
                        type="checkbox"
                        id={`filter.flaeche.${f.id}`}
                        checked={!filter.excludedFlaechen.includes(f.id)}
                        onChange={() =>
                          onFilterChange({
                            ...filter,
                            excludedFlaechen: toggle(
                              filter.excludedFlaechen,
                              f.id
                            ),
                          })
                        }
                        label={f.name}
                      />
                    ))}
                    <br />
                  </>
                )}

                <div style={groupLabelStyle}>Gastronomie</div>
                <Form.Check
                  type="radio"
                  id="filter.gastronomie.only"
                  checked={filter.nurGastronomie}
                  onChange={() =>
                    onFilterChange({ ...filter, nurGastronomie: true })
                  }
                  label="nur für Gastronomie geeignete Flächen"
                />
                <Form.Check
                  type="radio"
                  id="filter.gastronomie.all"
                  checked={!filter.nurGastronomie}
                  onChange={() =>
                    onFilterChange({ ...filter, nurGastronomie: false })
                  }
                  label="alle Flächen"
                />
                <br />
              </Form>
            </td>
            {/* PieChart renders its own <td> */}
            {wide && pieChart}
          </tr>
        </tbody>
      </table>
      {!wide && (
        <table width="100%">
          <tbody>
            <tr>{pieChart}</tr>
          </tbody>
        </table>
      )}
      <br />
      <Button size="sm" onClick={() => onFilterChange(DEFAULT_FILTER)}>
        Filter zurücksetzen (alle Ladenlokale anzeigen)
      </Button>
    </div>
  );
};
