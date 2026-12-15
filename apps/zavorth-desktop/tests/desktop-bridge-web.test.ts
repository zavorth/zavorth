// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { desktopBridge } from '../src/core/bridge/DesktopBridge';

/**
 * Browser-mode equivalents in the desktop bridge: when there is no Electron
 * preload API, notifications, wake-lock, title badge and favicon resolution
 * use real Web APIs instead of silently returning empty results.
 */
describe('DesktopBridge browser mode', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.title = 'Zavorth';
  });

  it('is not electron in jsdom and reports the web platform', () => {
    expect(desktopBridge.isElectron).toBe(false);
    expect(desktopBridge.platform).toBe('web');
  });

  it('shows a Notification when permission is granted and skips when denied', async () => {
    const instances: Array<{ title: string; body?: string }> = [];
    class FakeNotification {
      static permission = 'granted';
      static requestPermission = vi.fn(async () => 'granted');
      constructor(title: string, options?: { body?: string }) {
        instances.push({ title, body: options?.body });
      }
    }
    vi.stubGlobal('Notification', FakeNotification);

    await desktopBridge.showDesktopNotification({ title: 'Done', body: 'Reply ready' });
    expect(instances).toEqual([{ title: 'Done', body: 'Reply ready' }]);

    FakeNotification.permission = 'denied';
    await desktopBridge.showDesktopNotification({ title: 'Nope', body: 'hidden' });
    expect(instances).toHaveLength(1);
  });

  it('holds and releases a wake lock through the Wake Lock API', async () => {
    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });

    expect(await desktopBridge.getKeepAwake()).toEqual({ active: false });
    expect(await desktopBridge.setKeepAwake(true)).toEqual({ active: true });
    expect(request).toHaveBeenCalledWith('screen');
    expect(await desktopBridge.getKeepAwake()).toEqual({ active: true });

    expect(await desktopBridge.setKeepAwake(false)).toEqual({ active: false });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('badges the document title instead of a native dock badge', async () => {
    document.title = 'Zavorth Workspace';
    await desktopBridge.setWindowIndicator({ badgeCount: 3 });
    expect(document.title).toBe('(3) Zavorth Workspace');
    await desktopBridge.setWindowIndicator({ badgeCount: 0 });
    expect(document.title).toBe('Zavorth Workspace');
  });

  it('resolves a favicon as a data URL through fetch', async () => {
    const blob = new Blob(['icon-bytes'], { type: 'image/x-icon' });
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      blob: async () => blob,
    })));

    const result = await desktopBridge.resolveFavicon('https://example.com/page');
    expect(result.ok).toBe(true);
    expect(result.origin).toBe('https://example.com');
    expect(result.dataUrl).toMatch(/^data:image\/x-icon/);
  });

  it('degrades favicon resolution honestly when fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('cors');
    }));

    const result = await desktopBridge.resolveFavicon('https://example.com/page');
    expect(result).toEqual({ ok: false, origin: 'https://example.com', dataUrl: null });
  });
});
