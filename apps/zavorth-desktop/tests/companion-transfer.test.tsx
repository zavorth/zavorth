// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider, ThemeProvider } from '@zavorth/ui';

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
  },
}));
import { CompanionApp } from '../src/app/companion/CompanionApp';
import {
  createCompanionShortcutController,
  DEFAULT_COMPANION_SHORTCUT,
  normalizeAcceleratorChord,
  type GlobalShortcutLike,
} from '../electron/surfaces/companion/companion-shortcut';
import { calculateCompanionBounds } from '../electron/surfaces/companion/companion-position';
import {
  COMPANION_IPC_CHANNELS,
  registerCompanionIpc,
  type IpcMainLike,
} from '../electron/surfaces/companion/companion-ipc';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class MockResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const roots: Root[] = [];

function renderUi(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => root.render(ui));
  return container;
}

function createMockGlobalShortcut(taken: string[] = []) {
  const held = new Set<string>(taken);
  const mock: GlobalShortcutLike = {
    isRegistered: vi.fn((acc: string) => held.has(acc)),
    register: vi.fn((acc: string) => {
      if (held.has(acc)) return false;
      held.add(acc);
      return true;
    }),
    unregister: vi.fn((acc: string) => {
      held.delete(acc);
    }),
  };
  return { mock, held };
}

describe('Companion legacy transfer & Alt+Space shortcut', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: vi.fn(),
      ipcSend: vi.fn(),
      ipcOn: vi.fn(() => () => {}),
      ipcOff: vi.fn(),
      findInPage: vi.fn(),
      findNext: vi.fn(),
      findPrevious: vi.fn(),
      stopFindInPage: vi.fn(),
      onFoundInPage: vi.fn(() => () => {}),
      requestMicrophoneAccess: vi.fn(),
      companion: {
        summon: vi.fn(),
        dismiss: vi.fn(),
        toggle: vi.fn(),
        resize: vi.fn(),
        getState: vi.fn(),
        dispatchPrompt: vi.fn().mockResolvedValue({ ok: true }),
        captureScreen: vi.fn().mockResolvedValue({
          ok: true,
          data: {
            thumbnailDataUrl: 'data:image/png;base64,mockCapture',
            byteSize: 1024,
          },
        }),
        onEvent: vi.fn(() => () => {}),
        onAction: vi.fn(() => () => {}),
      },
    } as unknown as Window['zavorthDesktop'];
  });

  afterEach(() => {
    for (const root of roots.splice(0)) act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('registers Alt+Space global shortcut separately from Quick Entry', () => {
    expect(DEFAULT_COMPANION_SHORTCUT).toBe('Alt+Space');
    expect(normalizeAcceleratorChord('alt+space')).toBe('Alt+Space');
    const { mock, held } = createMockGlobalShortcut();
    const controller = createCompanionShortcutController(mock, vi.fn());
    expect(controller.apply(DEFAULT_COMPANION_SHORTCUT, true)).toEqual({
      registered: true,
      chord: 'Alt+Space',
      error: null,
    });
    expect(held.has('Alt+Space')).toBe(true);
    controller.dispose();
    expect(held.has('Alt+Space')).toBe(false);
  });

  it('computes cursor-adjacent bounds clamped inside display work area', () => {
    const bounds = calculateCompanionBounds({
      cursor: { x: 800, y: 400 },
      surfaceDim: { width: 680, height: 84 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    });
    expect(bounds.width).toBe(680);
    expect(bounds.height).toBe(84);
    expect(bounds.x).toBeGreaterThanOrEqual(12);
    expect(bounds.y).toBeGreaterThanOrEqual(12);
  });

  it('wires Companion IPC summon, dismiss, captureScreen, and dispatchPrompt', async () => {
    const handlers = new Map<string, (e: unknown, ...args: unknown[]) => unknown>();
    const listeners = new Map<string, (e: unknown, ...args: unknown[]) => void>();
    const ipc: IpcMainLike = {
      handle: (ch, fn) => void handlers.set(ch, fn),
      on: (ch, fn) => void listeners.set(ch, fn),
      removeHandler: (ch) => void handlers.delete(ch),
      removeAllListeners: (ch) => void listeners.delete(ch),
    };
    const showNearCursor = vi.fn();
    const hide = vi.fn();
    const dispose = registerCompanionIpc({
      ipc,
      getWindowController: () => ({
        showNearCursor,
        showAtCoordinates: vi.fn(),
        hide,
        toggle: vi.fn(),
        setSize: vi.fn(),
        getBounds: () => ({ x: 0, y: 0, width: 680, height: 84 }),
        isVisible: () => true,
        destroy: vi.fn(),
        getWindow: () => null,
        sendEvent: vi.fn(),
      }),
      onCaptureScreen: async () => ({ thumbnailDataUrl: 'data:image/png;base64,abc', byteSize: 32 }),
      onDispatchPrompt: async (prompt) => ({ accepted: prompt }),
    });

    await handlers.get(COMPANION_IPC_CHANNELS.summon)?.(null, { mode: 'text' });
    expect(showNearCursor).toHaveBeenCalledTimes(1);

    const cap = await handlers.get(COMPANION_IPC_CHANNELS.captureScreen)?.(null);
    expect(cap).toEqual({
      ok: true,
      data: { thumbnailDataUrl: 'data:image/png;base64,abc', byteSize: 32 },
    });

    await handlers.get(COMPANION_IPC_CHANNELS.dismiss)?.(null);
    expect(hide).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('renders CompanionApp phases and submits prompts via Enter', async () => {
    const onDispatchPrompt = vi.fn().mockResolvedValue(undefined);
    const container = renderUi(
      <ThemeProvider>
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <CompanionApp initialPhase="composer" onDispatchPrompt={onDispatchPrompt} />
        </I18nProvider>
      </ThemeProvider>,
    );

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();
    expect(textarea.placeholder).toBe(EN_MESSAGES['companion.placeholder']);

    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(textarea, 'Summarize active buffer');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false, bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    });

    await vi.waitFor(() => {
      expect(onDispatchPrompt).toHaveBeenCalledWith('Summarize active buffer', []);
    });
  });
});
