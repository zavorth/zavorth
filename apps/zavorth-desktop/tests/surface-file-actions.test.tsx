// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { IPC_CHANNELS, type SurfaceActionDispatch } from '../electron/bridge/IpcContracts';
import * as SessionBus from '../src/core/session/SessionBus';
import { TwoLineComposer } from '../src/presentation/zones/composer/TwoLineComposer';
import { executeSurfaceAction } from '../src/core/surfaces/SurfaceActionExecutor';
import { islandViewPayloadStore, islandViewStore } from '../src/core/surfaces/FloatingSurfaceBus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalDesktop = window.zavorthDesktop;
const roots: Root[] = [];
let ipcInvoke: ReturnType<typeof vi.fn>;

function action(
  name: string,
  data?: Readonly<Record<string, unknown>>,
): SurfaceActionDispatch {
  return {
    id: 'surface-island',
    requestId: `request-${name}`,
    type: 'island',
    action: name,
    data,
  };
}

function renderComposer(): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(<I18nProvider locale="en"><TwoLineComposer /></I18nProvider>);
  });
  return container;
}

beforeEach(() => {
  localStorage.clear();
  SessionBus.sessionsStore.set([]);
  SessionBus.botSessionsStore.set([]);
  SessionBus.activeSessionIdStore.set('');
  SessionBus.pickedElementStore.set(null);
  islandViewStore.set('upload');
  islandViewPayloadStore.set({});
  ipcInvoke = vi.fn(async () => null);
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke,
    ipcSend: async () => {},
    ipcOn: () => () => {},
    ipcOff: () => {},
  };
  vi.spyOn(SessionBus, 'initRuntimeSync').mockResolvedValue();
});

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
  SessionBus.activeSessionIdStore.set('');
  SessionBus.pickedElementStore.set(null);
  window.zavorthDesktop = originalDesktop;
  vi.restoreAllMocks();
});

describe('Island file and external-result actions', () => {
  it('leaves runtime synchronization to the connected workspace shell', () => {
    const initRuntimeSync = vi.mocked(SessionBus.initRuntimeSync);
    initRuntimeSync.mockClear();

    renderComposer();

    expect(initRuntimeSync).not.toHaveBeenCalled();
  });

  it('stages native file paths as real composer attachments before acknowledging selection', async () => {
    const container = renderComposer();
    ipcInvoke.mockImplementation(async (channel: string) => channel === IPC_CHANNELS.FILES_OPEN_DIALOG
      ? {
          status: 'selected',
          files: [
            { path: 'C:\\workspace\\notes.md', name: 'notes.md' },
            { path: 'C:\\workspace\\agent.ts', name: 'agent.ts' },
          ],
        }
      : null);

    let result: unknown;
    await act(async () => {
      result = await executeSurfaceAction(action('select-upload'));
    });

    expect(result).toEqual({ ok: true, id: 'surface-island' });
    expect(ipcInvoke).toHaveBeenCalledWith(IPC_CHANNELS.FILES_OPEN_DIALOG, undefined);
    const attachments = container.querySelectorAll('[data-testid="composer-attachment-item"]');
    expect(attachments).toHaveLength(2);
    expect(attachments[0]?.getAttribute('title')).toBe('C:\\workspace\\notes.md');
    expect(attachments[1]?.getAttribute('title')).toBe('C:\\workspace\\agent.ts');
    expect(container.querySelector('[data-testid="composer-attachment-tray"]')?.textContent)
      .toContain('notes.md');
    expect((container.querySelector('[data-testid="composer-input"]') as HTMLInputElement).value)
      .toContain('notes.md, agent.ts');
    expect(islandViewStore.get()).toBe('overview');
    expect(islandViewPayloadStore.get()).toEqual({});
  });

  it('treats native dialog cancellation as a no-op without inventing an attachment or error', async () => {
    const container = renderComposer();
    ipcInvoke.mockResolvedValue({ status: 'canceled' });

    let result: unknown;
    await act(async () => {
      result = await executeSurfaceAction(action('select-upload'));
    });

    expect(result).toEqual({ ok: true, id: 'surface-island' });
    expect(container.querySelector('[data-testid="composer-attachment-tray"]')).toBeNull();
    expect((container.querySelector('[data-testid="composer-input"]') as HTMLInputElement).value).toBe('');
    expect(islandViewStore.get()).toBe('upload');
  });

  it('rejects a selection addressed to another session without opening the native dialog', async () => {
    const container = renderComposer();

    let result: unknown;
    await act(async () => {
      result = await executeSurfaceAction(action('select-upload', { sessionId: 'another-session' }));
    });

    expect(result).toEqual({
      ok: false,
      id: 'surface-island',
      error: 'composer.session_mismatch',
    });
    expect(ipcInvoke).not.toHaveBeenCalledWith(IPC_CHANNELS.FILES_OPEN_DIALOG, undefined);
    expect(container.querySelector('[data-testid="composer-attachment-tray"]')).toBeNull();
    expect(islandViewStore.get()).toBe('upload');
  });

  it('rejects a late picker result after its originating composer unmounts', async () => {
    renderComposer();
    let resolvePicker!: (value: unknown) => void;
    ipcInvoke.mockImplementation(async (channel: string) => {
      if (channel !== IPC_CHANNELS.FILES_OPEN_DIALOG) return null;
      return new Promise((resolve) => { resolvePicker = resolve; });
    });

    let pending!: ReturnType<typeof executeSurfaceAction>;
    await act(async () => {
      pending = executeSurfaceAction(action('select-upload'));
      await Promise.resolve();
    });
    expect(ipcInvoke).toHaveBeenCalledWith(IPC_CHANNELS.FILES_OPEN_DIALOG, undefined);

    const root = roots.pop();
    act(() => root?.unmount());
    let result: unknown;
    await act(async () => {
      resolvePicker({
        status: 'selected',
        files: [{ path: 'C:\\workspace\\late.md', name: 'late.md' }],
      });
      result = await pending;
    });

    expect(result).toEqual({
      ok: false,
      id: 'surface-island',
      error: 'composer.session_changed',
    });
  });

  it('fails honestly when no composer consumer exists and rejects malformed picker responses', async () => {
    const withoutComposer = await executeSurfaceAction(action('select-upload'));
    expect(withoutComposer).toEqual({
      ok: false,
      id: 'surface-island',
      error: 'composer.consumer_unavailable',
    });
    expect(ipcInvoke).not.toHaveBeenCalled();

    renderComposer();
    ipcInvoke.mockResolvedValue({ status: 'selected', files: [{ path: '', name: '' }] });
    const malformed = await executeSurfaceAction(action('select-upload'));
    expect(malformed).toEqual({
      ok: false,
      id: 'surface-island',
      error: 'composer.file_picker_failed',
    });
  });

  it('opens a displayed result URL only after native confirmation and then closes the result view', async () => {
    islandViewStore.set('result');
    islandViewPayloadStore.set({ resultUrl: 'https://example.com/result' });
    ipcInvoke.mockImplementation(async (channel: string) => channel === IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL
      ? { ok: true }
      : null);

    const result = await executeSurfaceAction(action('open-result', {
      resultUrl: 'https://example.com/result',
    }));

    expect(result).toEqual({ ok: true, id: 'surface-island' });
    expect(ipcInvoke).toHaveBeenCalledExactlyOnceWith(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, {
      url: 'https://example.com/result',
    });
    expect(islandViewStore.get()).toBe('overview');
    expect(islandViewPayloadStore.get()).toEqual({});
  });

  it('preserves the result view and reports validation failure when the native boundary rejects a URL', async () => {
    islandViewStore.set('result');
    islandViewPayloadStore.set({ resultUrl: 'javascript:alert(1)' });
    ipcInvoke.mockResolvedValue({ ok: false, error: 'invalid_url' });

    const result = await executeSurfaceAction(action('open-result', {
      resultUrl: 'javascript:alert(1)',
    }));

    expect(result).toEqual({ ok: false, id: 'surface-island', error: 'surface.result_url_invalid' });
    expect(islandViewStore.get()).toBe('result');
    expect(islandViewPayloadStore.get()).toEqual({ resultUrl: 'javascript:alert(1)' });
  });

  it('requires an authoritative result URL instead of treating a title or path as a web destination', async () => {
    islandViewStore.set('result');
    islandViewPayloadStore.set({ title: 'A result', path: 'C:\\workspace\\result.txt' });

    const result = await executeSurfaceAction(action('open-result', {
      title: 'A result',
      path: 'C:\\workspace\\result.txt',
    }));

    expect(result).toEqual({ ok: false, id: 'surface-island', error: 'surface.result_url_required' });
    expect(ipcInvoke).not.toHaveBeenCalled();
    expect(islandViewStore.get()).toBe('result');
  });
});
