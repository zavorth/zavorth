import { atom } from 'nanostores';

export type DesktopChromeWidgetId =
  | 'sidebar'
  | 'statusbar'
  | 'command-palette'
  | 'overlays';

export interface DesktopChromeWidgetRegistration {
  readonly id: DesktopChromeWidgetId;
  readonly pluginId: string;
  readonly title: string;
}

export const $registeredDesktopChromeWidgets = atom<readonly DesktopChromeWidgetRegistration[]>([]);

/**
 * Registers a Desktop shell chrome widget (sidebar, statusbar, command-palette, overlays)
 * inside a reversible plugin fiber. Disabling its plugin unmounts that chrome widget cleanly.
 */
export function registerDesktopChromeWidget(entry: DesktopChromeWidgetRegistration): () => void {
  const current = $registeredDesktopChromeWidgets.get();
  $registeredDesktopChromeWidgets.set([...current.filter((item) => item.id !== entry.id), entry]);
  return () => {
    $registeredDesktopChromeWidgets.set(
      $registeredDesktopChromeWidgets.get().filter((item) => item.id !== entry.id),
    );
  };
}

export function isDesktopChromeWidgetEnabled(id: DesktopChromeWidgetId): boolean {
  return $registeredDesktopChromeWidgets.get().some((item) => item.id === id);
}

export function resetDesktopChromeRegistryForTests(): void {
  $registeredDesktopChromeWidgets.set([]);
}
