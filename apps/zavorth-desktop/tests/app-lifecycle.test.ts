import type { App, BrowserWindow, Event as ElectronEvent } from 'electron';
import { describe, expect, it, vi } from 'vitest';

import { installAppLifecycle } from '../electron/app-lifecycle.js';

type Listener = (...args: unknown[]) => void;

function createMockApp(primary: boolean): {
  app: App;
  listeners: Map<string, Listener[]>;
} {
  const listeners = new Map<string, Listener[]>();
  const app = {
    requestSingleInstanceLock: vi.fn(() => primary),
    exit: vi.fn(),
    on: vi.fn((event: string, listener: Listener) => {
      const entries = listeners.get(event) ?? [];
      entries.push(listener);
      listeners.set(event, entries);
      return app;
    }),
    removeListener: vi.fn((event: string, listener: Listener) => {
      const entries = listeners.get(event) ?? [];
      listeners.set(
        event,
        entries.filter((entry) => entry !== listener),
      );
      return app;
    }),
    whenReady: vi.fn(() => Promise.resolve()),
    setAsDefaultProtocolClient: vi.fn(() => true),
  };

  return { app: app as unknown as App, listeners };
}

function createWindow(): BrowserWindow {
  return {
    isDestroyed: () => false,
    isMinimized: () => true,
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
  } as unknown as BrowserWindow;
}

async function flushReady(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('installAppLifecycle', () => {
  it('exits a secondary instance without registering listeners', () => {
    const { app, listeners } = createMockApp(false);
    const dispatch = vi.fn();

    installAppLifecycle(app, {
      getMainWindow: () => null,
      dispatchDeepLink: dispatch,
      isDev: false,
    });

    expect(app.exit).toHaveBeenCalledWith(0);
    expect(listeners.size).toBe(0);
  });

  it('registers the protocol and queues an early link until the renderer is ready', async () => {
    const { app, listeners } = createMockApp(true);
    const dispatch = vi.fn();

    const handle = installAppLifecycle(app, {
      getMainWindow: () => null,
      dispatchDeepLink: dispatch,
      isDev: false,
    });
    await flushReady();

    expect(app.setAsDefaultProtocolClient).toHaveBeenCalledWith(
      'zavorth',
      process.execPath,
      [],
    );

    const openUrl = listeners.get('open-url')?.[0];
    expect(openUrl).toBeTypeOf('function');

    const event = { preventDefault: vi.fn() } as unknown as ElectronEvent;
    openUrl?.(event, 'zavorth://settings/providers');

    expect(event.preventDefault).toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();

    handle.markRendererReady();
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'settings', name: 'providers' }),
    );
  });

  it('focuses the main window and dispatches a second-instance link', async () => {
    const { app, listeners } = createMockApp(true);
    const dispatch = vi.fn();
    const window = createWindow();

    const handle = installAppLifecycle(app, {
      getMainWindow: () => window,
      dispatchDeepLink: dispatch,
      isDev: false,
    });
    await flushReady();
    handle.markRendererReady();

    const secondInstance = listeners.get('second-instance')?.[0];
    secondInstance?.({} as ElectronEvent, ['zavorth.exe', 'zavorth://usage']);

    expect(window.restore).toHaveBeenCalled();
    expect(window.show).toHaveBeenCalled();
    expect(window.focus).toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ kind: 'usage' }));
  });

  it('ignores a malformed link', async () => {
    const { app, listeners } = createMockApp(true);
    const dispatch = vi.fn();

    const handle = installAppLifecycle(app, {
      getMainWindow: () => null,
      dispatchDeepLink: dispatch,
      isDev: false,
    });
    await flushReady();
    handle.markRendererReady();

    const openUrl = listeners.get('open-url')?.[0];
    openUrl?.({ preventDefault: vi.fn() } as unknown as ElectronEvent, 'zavorth://unknown/x');

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('removes its listeners on dispose', async () => {
    const { app, listeners } = createMockApp(true);
    const handle = installAppLifecycle(app, {
      getMainWindow: () => null,
      dispatchDeepLink: vi.fn(),
      isDev: false,
    });
    await flushReady();

    handle.dispose();

    expect(listeners.get('second-instance')).toHaveLength(0);
    expect(listeners.get('open-url')).toHaveLength(0);
  });
});
