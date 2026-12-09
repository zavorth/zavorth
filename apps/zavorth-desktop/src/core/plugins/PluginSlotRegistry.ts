import type React from 'react';
import { atom } from 'nanostores';

export type ZavorthPluginSlotName =
  | 'titlebar-right'
  | 'studio-toolbar'
  | 'browser-toolbar'
  | 'ide-statusbar'
  | 'sidebar-footer'
  | 'sidebar-nav';

export interface PluginSlotRegistration {
  readonly id: string;
  readonly pluginId?: string;
  readonly slot: ZavorthPluginSlotName;
  readonly order?: number;
  readonly render: () => React.ReactNode;
}

export interface PluginTabRegistration {
  readonly id: string;
  readonly pluginId: string;
  readonly title: string;
  readonly description?: string;
  readonly order?: number;
  readonly render: () => React.ReactNode;
}

export const $pluginSlots = atom<readonly PluginSlotRegistration[]>([]);
export const $pluginTabs = atom<readonly PluginTabRegistration[]>([]);
export const $activePluginTabId = atom<string | null>(null);

/**
 * Agnostic UI Plugin Slot registry (zero core coupling).
 * Plugins register React renderers into named shell/pane slots and clean up via disposer.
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

/**
 * Registers a dynamic custom Desktop tab/surface contributed by a runtime plugin.
 * Returns an idempotent disposer that unmounts the tab and closes it if currently active.
 */
export function registerPluginTab(entry: PluginTabRegistration): () => void {
  const current = $pluginTabs.get();
  const next = [...current.filter((item) => item.id !== entry.id), entry].sort(
    (a, b) => (a.order ?? 100) - (b.order ?? 100),
  );
  $pluginTabs.set(next);
  return () => {
    $pluginTabs.set($pluginTabs.get().filter((item) => item.id !== entry.id));
    if ($activePluginTabId.get() === entry.id) {
      $activePluginTabId.set(null);
    }
  };
}

export function openPluginTab(tabId: string): void {
  if ($pluginTabs.get().some((tab) => tab.id === tabId)) {
    $activePluginTabId.set(tabId);
  }
}

export function closePluginTab(): void {
  $activePluginTabId.set(null);
}

export function resetPluginRegistryForTests(): void {
  $pluginSlots.set([]);
  $pluginTabs.set([]);
  $activePluginTabId.set(null);
}
