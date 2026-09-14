import { describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { installOfflineMode } from './offline-mode';

describe('offline mode', () => {
  it('disables sensitive actions and blocks events while offline', () => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>');
    const root = dom.window.document;
    const action = root.createElement('button');
    action.setAttribute('data-cron-action', 'trigger');
    root.body.append(action);
    vi.stubGlobal('navigator', dom.window.navigator);
    Object.defineProperty(dom.window.navigator, 'onLine', { configurable: true, value: false });
    vi.stubGlobal('window', dom.window);
    const cleanup = installOfflineMode(root);
    expect(action.disabled).toBe(true);
    expect(root.documentElement.dataset.connectionState).toBe('offline');
    const event = new root.defaultView!.Event('click', { bubbles: true, cancelable: true });
    action.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    cleanup();
    vi.unstubAllGlobals();
  });
});
