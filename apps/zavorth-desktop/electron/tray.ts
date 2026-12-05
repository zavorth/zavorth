/**
 * The native tray.
 *
 * A tray is an OS object, not a renderer surface. It fails soft: a missing or
 * undecodable icon logs the reason and leaves the app running without a tray,
 * because the icon is an affordance, never a reason to lose the window.
 */

import { Menu, Tray, nativeImage } from 'electron';
import { existsSync } from 'fs';

export interface TrayOptions {
  readonly iconPath: string;
  readonly onOpen: () => void;
  readonly onSettings: () => void;
  readonly onCheckUpdates: () => void;
  readonly onQuit: () => void;
}

export interface TrayHandle {
  destroy(): void;
}

const NOOP_TRAY: TrayHandle = {
  destroy(): void {},
};

export function installTray(options: TrayOptions): TrayHandle {
  if (!existsSync(options.iconPath)) {
    console.warn(`[tray] Icon not found at ${options.iconPath}; continuing without a tray.`);
    return NOOP_TRAY;
  }

  const image = nativeImage.createFromPath(options.iconPath);
  if (image.isEmpty()) {
    console.warn(`[tray] Icon at ${options.iconPath} could not be decoded; continuing without a tray.`);
    return NOOP_TRAY;
  }

  let tray: Tray;
  try {
    tray = new Tray(image);
  } catch (error: unknown) {
    console.warn('[tray] The platform refused to create a tray:', error);
    return NOOP_TRAY;
  }

  tray.setToolTip('Zavorth');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Zavorth', click: options.onOpen },
      { label: 'Settings', click: options.onSettings },
      { label: 'Check for updates', click: options.onCheckUpdates },
      { type: 'separator' },
      { label: 'Quit Zavorth', click: options.onQuit },
    ]),
  );
  tray.on('double-click', options.onOpen);

  return {
    destroy(): void {
      if (!tray.isDestroyed()) tray.destroy();
    },
  };
}
