import { useMemo, useState } from "react";

import { Button, Input, Popover, Switch, Tooltip } from "antd";
import { faGear } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import {
  isHostMountedKind,
  isImplementedKind,
  toggleAddonOverride,
} from "../../lib/addon-overrides";
import { usePersistedAddonOverrides } from "../../lib/addon-overrides-storage";
import { addonRows, type AddonRow } from "../../lib/addon-rows";
import { useAddonStore, useRouteAddons } from "../../lib/AddonStateContext";
import type { AddonKind } from "../../lib/registry";

const StatusDot = ({ on }: { on: boolean }) => (
  <span
    className={`w-2 h-2 rounded-full shrink-0 ${
      on ? "bg-blue-500" : "bg-gray-300"
    }`}
  />
);

const ConfigPopover = ({ config }: { config: unknown }) => (
  <Popover
    trigger="click"
    placement="left"
    title="Konfiguration"
    content={
      <pre className="text-xs bg-gray-100 rounded p-2 m-0 max-w-[420px] max-h-[320px] overflow-auto">
        {JSON.stringify(config, null, 2)}
      </pre>
    }
  >
    <button
      type="button"
      className="text-gray-400 hover:text-gray-600 bg-transparent border-0 cursor-pointer p-0"
      aria-label="Konfiguration anzeigen"
    >
      <FontAwesomeIcon icon={faGear} />
    </button>
  </Popover>
);

const AddonRowView = ({
  row,
  onToggle,
}: {
  row: AddonRow;
  onToggle: (kind: AddonKind, on: boolean) => void;
}) => {
  const { kind, declared, config, mounted, lockedReason } = row;

  const rowSwitch = (
    <Switch
      size="small"
      checked={mounted}
      disabled={!!lockedReason}
      onChange={(on) => onToggle(kind, on)}
      data-test-id={`addon-manager-switch-${kind}`}
    />
  );

  return (
    <li className="flex items-center gap-3 py-1.5">
      <StatusDot on={mounted} />
      <span className="font-mono text-sm grow truncate">{kind}</span>
      {declared && (
        <span className="text-xs text-gray-500 shrink-0">Route</span>
      )}
      {!isHostMountedKind(kind) && (
        <span className="text-xs text-gray-500 shrink-0">pro Layer</span>
      )}
      {!isImplementedKind(kind) && (
        <Tooltip
          title="in diesem Build nicht enthalten, der Schalter mountet nichts"
          placement="left"
        >
          <span className="text-xs text-gray-400 shrink-0">nicht im Build</span>
        </Tooltip>
      )}
      <span className="w-4 shrink-0 text-center">
        {config !== undefined && <ConfigPopover config={config} />}
      </span>
      {lockedReason ? (
        <Tooltip title={lockedReason} placement="left">
          {/* a disabled switch swallows its own events, so the tooltip needs a host */}
          <span className="shrink-0">{rowSwitch}</span>
        </Tooltip>
      ) : (
        rowSwitch
      )}
    </li>
  );
};

export const AddonPanel = () => {
  const [overrides, updateOverrides] = usePersistedAddonOverrides();
  const addons = useRouteAddons();
  const hasStore = useAddonStore() !== undefined;
  const rows = useMemo(
    () => addonRows(addons, overrides, hasStore),
    [addons, overrides, hasStore]
  );
  const [search, setSearch] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);

  const mountedCount = rows.filter(({ mounted }) => mounted).length;
  const term = search.trim().toLowerCase();
  const visible = rows.filter(
    (row) =>
      (!activeOnly || row.mounted) &&
      (!term || row.kind.toLowerCase().includes(term))
  );

  /**
   * The update also stores the result, so the same set of addons comes back
   * after a reload.
   */
  const toggle = (kind: AddonKind, on: boolean) =>
    updateOverrides((previous) => toggleAddonOverride(previous, kind, on));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="text-gray-500 font-mono text-sm">
          {mountedCount} von {rows.length} aktiv
        </span>
        <Button
          size="small"
          type={activeOnly ? "primary" : "default"}
          onClick={() => setActiveOnly((previous) => !previous)}
        >
          Nur aktive
        </Button>
      </div>
      <Input
        allowClear
        placeholder="Addons durchsuchen..."
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {visible.length ? (
        <ul className="flex flex-col list-none p-0 m-0 divide-y divide-gray-100">
          {visible.map((row) => (
            <AddonRowView key={row.kind} row={row} onToggle={toggle} />
          ))}
        </ul>
      ) : (
        <p className="text-gray-500 m-0">Kein Addon passt zu diesem Filter.</p>
      )}
    </div>
  );
};
