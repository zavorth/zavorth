import {
  ZAVORTH_MODE_ATTRIBUTE,
  ZAVORTH_SKIN_ATTRIBUTE,
  clearResolvedTokenColors,
  resolveTokenColor,
  toHexColor,
} from '@zavorth/ui';
import {
  IPC_CHANNELS,
  type TitleBarOverlayPayload,
} from '../../../electron/bridge/IpcContracts.js';
import {
  WINDOW_CONTROLS_OVERLAY_HEIGHT,
  usesWindowControlsOverlay,
} from '../../../electron/bridge/WindowChrome.js';
import { desktopBridge } from './DesktopBridge';
import { rendererLogger } from '../logging/rendererLogger.js';

/**
 * Keeps the native window controls overlay in step with the active theme.
 *
 * The overlay is drawn by the operating system, so it cannot read CSS
 * variables. The renderer is the only side that knows which theme is active,
 * so it resolves the design tokens and pushes concrete colours to the main
 * process.
 */

/** The surface the page shows at the top of the window. */
const OVERLAY_SURFACE_TOKEN = '--zv-alias-surface-canvas';

/** The colour of the window control glyphs. */
const OVERLAY_SYMBOL_TOKEN = '--zv-alias-text-muted';

function readOverlayPayload(): TitleBarOverlayPayload {
  return {
    color: toHexColor(resolveTokenColor(OVERLAY_SURFACE_TOKEN, 'backgroundColor')),
    symbolColor: toHexColor(resolveTokenColor(OVERLAY_SYMBOL_TOKEN)),
    height: WINDOW_CONTROLS_OVERLAY_HEIGHT,
  };
}

async function pushOverlay(): Promise<void> {
  clearResolvedTokenColors();

  const payload = readOverlayPayload();

  try {
    await desktopBridge.ipcInvoke<void, TitleBarOverlayPayload>(
      IPC_CHANNELS.WINDOW_SET_TITLE_BAR_OVERLAY,
      payload,
    );
  } catch (error) {
    rendererLogger.error('Failed to sync the native window controls overlay', error);
  }
}

/**
 * Starts the overlay sync and returns the disposer that stops it.
 *
 * The overlay follows the theme in both directions: the host may pin a mode
 * or name a skin through the document attributes, and the operating system
 * may change the colour scheme when the host follows the system.
 */
export function startNativeChromeSync(): () => void {
  if (!desktopBridge.isElectron) return () => {};
  if (!usesWindowControlsOverlay(desktopBridge.platform)) return () => {};

  const observer = new MutationObserver(() => {
    void pushOverlay();
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [ZAVORTH_MODE_ATTRIBUTE, ZAVORTH_SKIN_ATTRIBUTE],
  });

  const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
  const onColorSchemeChange = (): void => {
    void pushOverlay();
  };
  colorScheme.addEventListener('change', onColorSchemeChange);

  void pushOverlay();

  return () => {
    observer.disconnect();
    colorScheme.removeEventListener('change', onColorSchemeChange);
  };
}
