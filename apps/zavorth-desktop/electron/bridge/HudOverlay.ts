/**
 * HUD overlay adapters (Hermes pattern).
 *
 * Electron `alwaysOnTop` is the generic ask, applied at window creation.
 * Some compositors ignore it (Hyprland tiles the toplevel); each adapter
 * then speaks that compositor's dialect. `promoteHudOverlay` is the one
 * call site, fired after the HUD is revealed; on non-Hyprland systems it
 * answers false immediately and the Electron ask stands.
 */

import { promoteHudOnHyprland } from './HudHyprland.js';
import { hyprlandRequest } from './HyprlandSocket.js';

export interface HudElectronOverlayWindow {
  setAlwaysOnTop(flag: boolean, level?: string): void;
  setVisibleOnAllWorkspaces?(
    visible: boolean,
    options?: { skipTransformProcessType?: boolean; visibleOnFullScreen?: boolean },
  ): void;
}

/** The always-on-top ask Electron itself can honor, per platform. */
export function applyHudElectronOverlay(win: HudElectronOverlayWindow, platform: string): void {
  win.setAlwaysOnTop(true, platform === 'darwin' ? 'floating' : 'screen-saver');

  if (platform !== 'darwin') {
    return;
  }

  try {
    win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  } catch {
    // Not supported everywhere — best effort.
  }
}

/**
 * Ask the running compositor to treat the HUD as an overlay (Hyprland:
 * float + pin). Returns true when an adapter applied; false is "nothing
 * to do / not that compositor".
 */
export async function promoteHudOverlay(options: { title: string }): Promise<boolean> {
  return promoteHudOnHyprland({ title: options.title, request: hyprlandRequest });
}
