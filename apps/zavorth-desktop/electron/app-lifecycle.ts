/**
 * Application lifecycle: one instance, one protocol, one place to hand a
 * deep link to the renderer.
 *
 * The module owns the OS-level facts that must happen before a window exists:
 * the single-instance lock, protocol registration and the `open-url` /
 * `second-instance` events. It queues links until the renderer says it is
 * ready, so a cold start never loses one.
 */

import type { App, BrowserWindow, Event as ElectronEvent } from 'electron';
import path from 'path';

import {
  extractDeepLinkFromArgv,
  parseDeepLink,
  ZAVORTH_DEV_PROTOCOL,
  ZAVORTH_PROTOCOL,
  type DeepLinkTarget,
} from '../src/core/contracts/deep-link.js';

export interface AppLifecycleOptions {
  /** The window a second launch should focus. */
  readonly getMainWindow: () => BrowserWindow | null;
  /** Delivers a parsed link to the renderer. */
  readonly dispatchDeepLink: (target: DeepLinkTarget) => void;
  /** Development builds also answer the `zavorth-dev` scheme. */
  readonly isDev: boolean;
}

export interface AppLifecycleHandle {
  /** The renderer subscribed to its channel; flush what waited for it. */
  markRendererReady(): void;
  /** Removes every listener this installer added. */
  dispose(): void;
}

const NOOP_HANDLE: AppLifecycleHandle = {
  markRendererReady(): void {},
  dispose(): void {},
};

/**
 * Installs the lifecycle and reports whether this process is the primary one.
 *
 * A secondary instance exits immediately with `app.exit(0)`. The legacy app
 * documents why `quit()` is wrong here: the quitting secondary would terminate
 * the primary's live backend. The primary then focuses its window and handles
 * the link that caused the second launch.
 */
export function installAppLifecycle(app: App, options: AppLifecycleOptions): AppLifecycleHandle {
  if (!app.requestSingleInstanceLock()) {
    app.exit(0);
    return NOOP_HANDLE;
  }

  const schemes = options.isDev
    ? [ZAVORTH_DEV_PROTOCOL, ZAVORTH_PROTOCOL]
    : [ZAVORTH_PROTOCOL];
  const pending: DeepLinkTarget[] = [];
  let rendererReady = false;
  let disposed = false;

  const focusMainWindow = (): void => {
    const window = options.getMainWindow();
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  };

  const dispatch = (raw: string): void => {
    const target = parseDeepLink(raw);
    if (!target) return;
    if (rendererReady) {
      options.dispatchDeepLink(target);
      return;
    }
    pending.push(target);
  };

  const onSecondInstance = (_event: ElectronEvent, argv: string[]): void => {
    focusMainWindow();
    const raw = extractDeepLinkFromArgv(argv, schemes);
    if (raw) dispatch(raw);
  };

  const onOpenUrl = (event: ElectronEvent, url: string): void => {
    event.preventDefault();
    dispatch(url);
  };

  const registerProtocol = (): void => {
    for (const scheme of schemes) {
      const developmentEntry = options.isDev
        ? [path.resolve(process.argv[1] ?? '.')]
        : [];
      try {
        app.setAsDefaultProtocolClient(scheme, process.execPath, developmentEntry);
      } catch (error: unknown) {
        console.warn(`[app-lifecycle] Could not register the ${scheme} protocol:`, error);
      }
    }
  };

  app.on('second-instance', onSecondInstance);
  app.on('open-url', onOpenUrl);

  void app.whenReady().then(() => {
    if (disposed) return;
    registerProtocol();
    const coldStartLink = extractDeepLinkFromArgv(process.argv, schemes);
    if (coldStartLink) dispatch(coldStartLink);
  });

  return {
    markRendererReady(): void {
      if (rendererReady || disposed) return;
      rendererReady = true;
      while (pending.length > 0) {
        const next = pending.shift();
        if (next) options.dispatchDeepLink(next);
      }
    },
    dispose(): void {
      disposed = true;
      app.removeListener('second-instance', onSecondInstance);
      app.removeListener('open-url', onOpenUrl);
      pending.length = 0;
    },
  };
}
