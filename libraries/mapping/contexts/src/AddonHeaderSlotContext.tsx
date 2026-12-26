import { createContext, type ReactNode } from "react";

/**
 * The app header's slot for addon buttons. An addon registers what it wants
 * in the header, the host app renders the registered entries wherever its
 * header has room; neither knows the other's layout. `AddonProvider` holds
 * one registry per provider, so a route's addons land in that route's header.
 *
 * The registry keeps entries outside React state: an addon re-registers its
 * button on every render it makes, and only the outlet re-renders with it.
 */

export type AddonHeaderEntry = {
  id: number;
  order: number;
  node: ReactNode;
};

export type AddonHeaderSlotRegistry = {
  register: (order: number, node: ReactNode) => number;
  update: (id: number, order: number, node: ReactNode) => void;
  unregister: (id: number) => void;
  /** the entries in header order, a new array after every change */
  getEntries: () => readonly AddonHeaderEntry[];
  subscribe: (listener: () => void) => () => void;
};

const EMPTY_ENTRIES: readonly AddonHeaderEntry[] = [];

export const createAddonHeaderSlotRegistry = (): AddonHeaderSlotRegistry => {
  const byId = new Map<number, AddonHeaderEntry>();
  const listeners = new Set<() => void>();
  let entries: readonly AddonHeaderEntry[] = EMPTY_ENTRIES;
  let nextId = 1;

  const changed = () => {
    // order first, then the order of registration for equal values
    entries = [...byId.values()].sort((a, b) => a.order - b.order || a.id - b.id);
    for (const listener of listeners) listener();
  };

  return {
    register: (order, node) => {
      const id = nextId++;
      byId.set(id, { id, order, node });
      changed();
      return id;
    },
    update: (id, order, node) => {
      if (!byId.has(id)) return;
      byId.set(id, { id, order, node });
      changed();
    },
    unregister: (id) => {
      if (byId.delete(id)) changed();
    },
    getEntries: () => entries,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

/** null without an `AddonProvider` above: then header buttons are dropped */
export const AddonHeaderSlotContext =
  createContext<AddonHeaderSlotRegistry | null>(null);
