import { useContext, useEffect, useState } from "react";
import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";
import type { LeerstandFilter } from "../helper/filter";
import { describeFilter } from "../helper/filter";
import type { Lookups } from "../types/lookups";

interface HashHistory {
  location: { search: string };
  listen: (listener: () => void) => () => void;
}

interface FilterTitleProps {
  filter: LeerstandFilter;
  lookups?: Lookups;
}

export const FilterTitle = ({ filter, lookups }: FilterTitleProps) => {
  const { history } = useContext(TopicMapContext) as { history: HashHistory };
  const [search, setSearch] = useState(history.location.search);

  useEffect(
    () => history.listen(() => setSearch(history.location.search)),
    [history]
  );

  const description = describeFilter(filter, lookups);
  if (!new URLSearchParams(search).has("title") || !description) return null;

  return (
    <div
      style={{
        position: "absolute",
        top: 50,
        left: 54,
        right: 54,
        zIndex: 555,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          background: "#ffffff",
          opacity: 0.9,
          color: "black",
          padding: "4px 10px",
          borderRadius: 4,
          textAlign: "center",
        }}
      >
        <b>Meine Ladenlokale:</b> {description}
      </div>
    </div>
  );
};
