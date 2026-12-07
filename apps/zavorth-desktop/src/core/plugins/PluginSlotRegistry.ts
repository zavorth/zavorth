import type React from 'react';
import { atom } from 'nanostores';

export type ZavorthPluginSlotName =
  | 'titlebar-right'
  | 'studio-toolbar'
  | 'browser-toolbar'
  | 'ide-statusbar'
  | 'sidebar-footer';

export interface PluginSlotRegistration {
  readonly id: string;
  readonly slot: ZavorthPluginSlotName;
  readonly order?: number;
  readonly render: () => React.ReactNode;
}

export const $pluginSlots = atom<readonly PluginSlotRegistration[]>([]);

/**
 * Agnostic UI Plugin Slot registry (zero core coupling).
 * Plugins register React renderers into named shell/pane slots and clean up on unmount.
 */
export function registerPluginSlot(entry: PluginSlotRegistration): () => void {
  const current = $pluginSlots.get();
  const next = [...current.filter((item) => item.id !== entry.id), entry].sort(
    (a, b) => (a.order ?? 100) - (b.order ?? 100),
  );
  $pluginSlots.set(next);
  return () => {
    $pluginSlots.set($pluginSlots.get().filter((item) => item.id !== entry.id));
  };
}
