// @vitest-environment jsdom
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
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
import {
  calculateCompanionBounds,
  calculateResizedCompanionBounds,
} from '../electron/surfaces/companion/companion-position';
import {
  readCompanionSettings,
  sanitizeCompanionSettings,
  writeCompanionSettings,
} from '../electron/surfaces/companion/companion-settings';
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
        reportDispatchResult: vi.fn(),
        cancel: vi.fn().mockResolvedValue({ ok: true }),
        captureScreen: vi.fn().mockResolvedValue({
          ok: true,
          data: {
            captureId: 'capture-1',
            thumbnailDataUrl: 'data:image/png;base64,mockCapture',
            byteSize: 1024,
          },
        }),
        readCapture: vi.fn(),
        getSettings: vi.fn().mockResolvedValue({
          enabled: true,
          shortcut: 'Alt+Space',
          voiceMuted: false,
        }),
        updateSettings: vi.fn(),
        setVoiceMuted: vi.fn().mockResolvedValue({
          ok: true,
          settings: { enabled: true, shortcut: 'Alt+Space', voiceMuted: false },
        }),
        pushEvent: vi.fn(),
        onEvent: vi.fn(() => () => {}),
        onContext: vi.fn(() => () => {}),
        onCancel: vi.fn(() => () => {}),
        onVoiceMuted: vi.fn(() => () => {}),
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

  it('resizes around the top-left instead of re-anchoring on the cursor', () => {
    const workArea = { x: 0, y: 0, width: 1000, height: 800 };
    const stable = calculateResizedCompanionBounds({
      bounds: { x: 100, y: 120, width: 400, height: 200 },
      surfaceDim: { width: 680, height: 300 },
      workArea,
    });
    expect(stable).toEqual({ x: 100, y: 120, width: 680, height: 300 });

    const clamped = calculateResizedCompanionBounds({
      bounds: { x: 900, y: 700, width: 400, height: 200 },
      surfaceDim: { width: 680, height: 300 },
      workArea,
    });
    expect(clamped.x).toBe(308);
    expect(clamped.y).toBe(488);
  });

  it('persists the voice mute preference and defaults it to false', () => {
    expect(
      sanitizeCompanionSettings({ enabled: true, shortcut: 'Alt+Space', voiceMuted: true })
        .voiceMuted,
    ).toBe(true);
    expect(
      sanitizeCompanionSettings({ enabled: true, shortcut: 'Alt+Space' }).voiceMuted,
    ).toBe(false);
  });

  it('writes companion settings atomically and reads them back', () => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-companion-settings-'));
    try {
      const first = { enabled: true, shortcut: 'Alt+Space', voiceMuted: true };
      expect(writeCompanionSettings(userDataDir, first)).toBe(true);
      expect(readCompanionSettings(userDataDir)).toEqual(first);

      expect(writeCompanionSettings(userDataDir, { ...first, voiceMuted: false })).toBe(true);
      expect(readCompanionSettings(userDataDir).voiceMuted).toBe(false);
      expect(fs.readdirSync(userDataDir)).toEqual(['companion-settings.json']);
    } finally {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  it('acks dispatch end-to-end and forwards mute/cancel to the main window', async () => {
    const handlers = new Map<string, (e: unknown, ...args: unknown[]) => unknown>();
    const listeners = new Map<string, (e: unknown, ...args: unknown[]) => void>();
    const ipc: IpcMainLike = {
      handle: (ch, fn) => void handlers.set(ch, fn),
      on: (ch, fn) => void listeners.set(ch, fn),
      removeHandler: (ch) => void handlers.delete(ch),
      removeAllListeners: (ch) => void listeners.delete(ch),
    };
    const sendToMain = vi.fn(() => true);
    const onSetVoiceMuted = vi.fn().mockResolvedValue({
      ok: true,
      settings: { enabled: true, shortcut: 'Alt+Space', voiceMuted: true },
    });
    const dispose = registerCompanionIpc({
      ipc,
      isTrustedSender: () => true,
      sendToMain,
      getWindowController: () => ({
        showNearCursor: vi.fn(),
        showAtCoordinates: vi.fn(),
        hide: vi.fn(),
        toggle: vi.fn(),
        setSize: vi.fn(),
        getBounds: () => ({ x: 0, y: 0, width: 680, height: 84 }),
        isVisible: () => true,
        destroy: vi.fn(),
        getWindow: () => null,
        sendEvent: vi.fn(),
      }),
      onSetVoiceMuted,
    });

    const pending = handlers.get(COMPANION_IPC_CHANNELS.dispatchPrompt)?.(null, {
      prompt: 'Hello from the card',
      attachments: [
        {
          id: 'a1',
          name: 'voice.webm',
          mimeType: 'audio/webm',
          dataUrl: 'data:audio/webm;base64,AAAA',
          kind: 'audio',
        },
      ],
    });
    expect(sendToMain).toHaveBeenCalledWith(
      COMPANION_IPC_CHANNELS.action,
      expect.objectContaining({
        prompt: 'Hello from the card',
        attachments: [expect.objectContaining({ name: 'voice.webm', kind: 'audio' })],
      }),
    );
    const actionPayload = sendToMain.mock.calls[0]?.[1] as { requestId?: string };
    expect(typeof actionPayload.requestId).toBe('string');

    listeners.get(COMPANION_IPC_CHANNELS.dispatchResult)?.(null, {
      requestId: actionPayload.requestId,
      result: { ok: true },
    });
    await expect(pending).resolves.toEqual({ ok: true });

    await handlers.get(COMPANION_IPC_CHANNELS.setVoiceMuted)?.(null, { muted: true });
    expect(onSetVoiceMuted).toHaveBeenCalledWith(true);
    expect(sendToMain).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.voiceMuted, {
      muted: true,
    });

    await handlers.get(COMPANION_IPC_CHANNELS.cancel)?.(null);
    expect(sendToMain).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.cancel, {});

    dispose();
  });

  it('rejects Companion IPC from renderers outside the trusted windows', async () => {
    const handlers = new Map<string, (e: unknown, ...args: unknown[]) => unknown>();
    const listeners = new Map<string, (e: unknown, ...args: unknown[]) => void>();
    const ipc: IpcMainLike = {
      handle: (ch, fn) => void handlers.set(ch, fn),
      on: (ch, fn) => void listeners.set(ch, fn),
      removeHandler: (ch) => void handlers.delete(ch),
      removeAllListeners: (ch) => void listeners.delete(ch),
    };
    const toggle = vi.fn();
    const sendEvent = vi.fn();
    const sendToMain = vi.fn(() => true);
    const isTrustedSender = vi.fn((event: unknown, _scope: 'app' | 'main') =>
      Boolean((event as { trusted?: boolean } | null)?.trusted),
    );
    const dispose = registerCompanionIpc({
      ipc,
      isTrustedSender,
      sendToMain,
      getWindowController: () => ({
        showNearCursor: vi.fn(),
        showAtCoordinates: vi.fn(),
        hide: vi.fn(),
        toggle,
        setSize: vi.fn(),
        getBounds: () => null,
        isVisible: () => false,
        destroy: vi.fn(),
        getWindow: () => null,
        sendEvent,
      }),
    });

    await expect(
      handlers.get(COMPANION_IPC_CHANNELS.dispatchPrompt)?.({ trusted: false }, { prompt: 'nope' }),
    ).resolves.toEqual({ ok: false, error: 'companion.untrustedSender' });
    expect(sendToMain).not.toHaveBeenCalled();

    listeners.get(COMPANION_IPC_CHANNELS.toggle)?.({ trusted: false });
    expect(toggle).not.toHaveBeenCalled();

    listeners.get(COMPANION_IPC_CHANNELS.pushEvent)?.(
      { trusted: false },
      { type: 'token', token: 'injected' },
    );
    expect(sendEvent).not.toHaveBeenCalled();

    listeners.get(COMPANION_IPC_CHANNELS.toggle)?.({ trusted: true });
    expect(toggle).toHaveBeenCalledTimes(1);
    await expect(
      handlers.get(COMPANION_IPC_CHANNELS.getSettings)?.({ trusted: true }),
    ).resolves.toEqual({ enabled: true, shortcut: 'Alt+Space' });
    expect(isTrustedSender).toHaveBeenCalledWith(expect.anything(), 'main');

    dispose();
  });

  it('stages a capture in main and reads the full bytes only on submit', async () => {
    const handlers = new Map<string, (e: unknown, ...args: unknown[]) => unknown>();
    const ipc: IpcMainLike = {
      handle: (ch, fn) => void handlers.set(ch, fn),
      on: vi.fn(),
      removeHandler: (ch) => void handlers.delete(ch),
      removeAllListeners: vi.fn(),
    };
    const dispose = registerCompanionIpc({
      ipc,
      isTrustedSender: () => true,
      getWindowController: () => ({
        showNearCursor: vi.fn(),
        showAtCoordinates: vi.fn(),
        hide: vi.fn(),
        toggle: vi.fn(),
        setSize: vi.fn(),
        getBounds: () => ({ x: 0, y: 0, width: 680, height: 84 }),
        isVisible: () => true,
        destroy: vi.fn(),
        getWindow: () => null,
        sendEvent: vi.fn(),
      }),
      onCaptureScreen: async () => ({
        buffer: Buffer.from([1, 2, 3]),
        thumbnailDataUrl: 'data:image/png;base64,AAA',
        byteSize: 3,
      }),
    });

    const cap = (await handlers.get(COMPANION_IPC_CHANNELS.captureScreen)?.(null)) as {
      ok: boolean;
      data?: { captureId?: string; thumbnailDataUrl?: string };
    };
    expect(cap.ok).toBe(true);
    expect(cap.data?.thumbnailDataUrl).toBe('data:image/png;base64,AAA');
    expect(typeof cap.data?.captureId).toBe('string');

    const read = await handlers.get(COMPANION_IPC_CHANNELS.readCapture)?.(null, {
      captureId: cap.data?.captureId,
    });
    expect(read).toMatchObject({
      ok: true,
      data: { dataUrl: 'data:image/png;base64,AQID', byteSize: 3 },
    });

    dispose();
  });

  it('refuses capture when the host preference is disabled', async () => {
    const handlers = new Map<string, (e: unknown, ...args: unknown[]) => unknown>();
    const ipc: IpcMainLike = {
      handle: (ch, fn) => void handlers.set(ch, fn),
      on: vi.fn(),
      removeHandler: (ch) => void handlers.delete(ch),
      removeAllListeners: vi.fn(),
    };
    const onCaptureScreen = vi.fn();
    const dispose = registerCompanionIpc({
      ipc,
      isTrustedSender: () => true,
      getWindowController: () => ({
        showNearCursor: vi.fn(),
        showAtCoordinates: vi.fn(),
        hide: vi.fn(),
        toggle: vi.fn(),
        setSize: vi.fn(),
        getBounds: () => ({ x: 0, y: 0, width: 680, height: 84 }),
        isVisible: () => true,
        destroy: vi.fn(),
        getWindow: () => null,
        sendEvent: vi.fn(),
      }),
      isCaptureEnabled: () => false,
      onCaptureScreen,
    });

    await expect(handlers.get(COMPANION_IPC_CHANNELS.captureScreen)?.(null)).resolves.toEqual({
      ok: false,
      error: 'capture.disabled',
    });
    expect(onCaptureScreen).not.toHaveBeenCalled();
    dispose();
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
    const sendEvent = vi.fn();
    const dispose = registerCompanionIpc({
      ipc,
      isTrustedSender: () => true,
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
        sendEvent,
      }),
      onCaptureScreen: async () => ({ thumbnailDataUrl: 'data:image/png;base64,abc', byteSize: 32 }),
      onDispatchPrompt: async (prompt) => ({ accepted: prompt }),
    });

    await handlers.get(COMPANION_IPC_CHANNELS.summon)?.(null, { mode: 'text' });
    expect(showNearCursor).toHaveBeenCalledTimes(1);

    const cap = await handlers.get(COMPANION_IPC_CHANNELS.captureScreen)?.(null);
    expect(cap).toMatchObject({
      ok: true,
      data: {
        thumbnailDataUrl: 'data:image/png;base64,abc',
        byteSize: 32,
      },
    });
    const captureId = (cap as { data?: { captureId?: string } }).data?.captureId;
    expect(typeof captureId).toBe('string');

    const dispatch = await handlers.get(COMPANION_IPC_CHANNELS.dispatchPrompt)?.(null, {
      prompt: 'Summarize',
    });
    expect(dispatch).toEqual({ ok: true });

    const streamEvent = { type: 'token', token: 'Live answer' };
    listeners.get(COMPANION_IPC_CHANNELS.pushEvent)?.(null, streamEvent);
    expect(sendEvent).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.event, streamEvent);

    await handlers.get(COMPANION_IPC_CHANNELS.dismiss)?.(null);
    expect(hide).toHaveBeenCalledTimes(1);
    dispose();
    expect(listeners.has(COMPANION_IPC_CHANNELS.pushEvent)).toBe(false);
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

  it('enters thinking on submit and renders streamed tokens until completed', async () => {
    let eventListener: ((payload: unknown) => void) | null = null;
    window.zavorthDesktop!.companion!.onEvent = vi.fn((cb: (payload: unknown) => void) => {
      eventListener = cb;
      return () => {};
    });
    const onDispatchPrompt = vi.fn().mockResolvedValue(undefined);

    const container = renderUi(
      <ThemeProvider>
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <CompanionApp initialPhase="composer" onDispatchPrompt={onDispatchPrompt} />
        </I18nProvider>
      </ThemeProvider>,
    );

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(textarea, 'Explain the live turn');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false, bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    });

    expect(container.querySelector('[data-phase="thinking"]')).not.toBeNull();

    await act(async () => {
      eventListener?.({ type: 'token', token: 'The answer is ' });
      eventListener?.({ type: 'token', token: 'streaming.' });
    });

    expect(container.querySelector('[data-phase="response"]')).not.toBeNull();
    expect(container.textContent).toContain('The answer is streaming.');

    await act(async () => {
      eventListener?.({ type: 'completed' });
    });

    await act(async () => {
      eventListener?.({ type: 'reset' });
    });

    expect(container.querySelector('[data-phase="composer"]')).not.toBeNull();
    expect(container.textContent).not.toContain('The answer is streaming.');
  });

  it('injects the captured selection as context and dispatches it with the prompt', async () => {
    let contextListener: ((payload: { text: string }) => void) | null = null;
    const onDispatchPrompt = vi.fn().mockResolvedValue(undefined);

    window.zavorthDesktop!.companion!.onContext = vi.fn(
      (cb: (payload: { text: string }) => void) => {
        contextListener = cb;
        return () => {};
      },
    );

    const container = renderUi(
      <ThemeProvider>
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <CompanionApp initialPhase="composer" onDispatchPrompt={onDispatchPrompt} />
        </I18nProvider>
      </ThemeProvider>,
    );

    await act(async () => {
      contextListener?.({ text: 'const answer = 42;' });
    });

    expect(container.textContent).toContain('const answer = 42;');

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(textarea, 'Explain this');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false, bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    });

    await vi.waitFor(() => {
      expect(onDispatchPrompt).toHaveBeenCalledWith(
        '[Context: Selected Text]\n"const answer = 42;"\n\nExplain this',
        [],
      );
    });
  });

  it('clears a previous selection when the next summon captures nothing', async () => {
    let contextListener: ((payload: { text: string }) => void) | null = null;

    window.zavorthDesktop!.companion!.onContext = vi.fn(
      (cb: (payload: { text: string }) => void) => {
        contextListener = cb;
        return () => {};
      },
    );

    const container = renderUi(
      <ThemeProvider>
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <CompanionApp initialPhase="composer" />
        </I18nProvider>
      </ThemeProvider>,
    );

    await act(async () => {
      contextListener?.({ text: 'stale selection' });
    });
    expect(container.textContent).toContain('stale selection');

    await act(async () => {
      contextListener?.({ text: '' });
    });
    expect(container.textContent).not.toContain('stale selection');
  });

  it('reads a real file and forwards the attachment bytes on submit', async () => {
    const onDispatchPrompt = vi.fn().mockResolvedValue(undefined);
    const container = renderUi(
      <ThemeProvider>
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <CompanionApp initialPhase="composer" onDispatchPrompt={onDispatchPrompt} />
        </I18nProvider>
      </ThemeProvider>,
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([new Uint8Array([104, 105])], 'notes.txt', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    await vi.waitFor(() => {
      expect(container.querySelector('[data-kind="file"]')).not.toBeNull();
    });

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(textarea, 'Summarize this file');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false, bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    });

    await vi.waitFor(() => {
      expect(onDispatchPrompt).toHaveBeenCalledTimes(1);
      const attachments = onDispatchPrompt.mock.calls[0]?.[1] as
        | readonly { name?: string; mimeType?: string; kind?: string; dataUrl?: string }[]
        | undefined;
      expect(attachments?.[0]).toMatchObject({
        name: 'notes.txt',
        mimeType: 'text/plain',
        kind: 'file',
      });
      expect(attachments?.[0]?.dataUrl).toContain('base64,');
    });
  });

  it('keeps the draft visible when the gateway rejects the model input', async () => {
    const onDispatchPrompt = vi.fn().mockRejectedValue(new Error('The selected model cannot read audio.'));
    const container = renderUi(
      <ThemeProvider>
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <CompanionApp initialPhase="composer" onDispatchPrompt={onDispatchPrompt} />
        </I18nProvider>
      </ThemeProvider>,
    );

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(textarea, 'Keep this text');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false, bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    });

    await vi.waitFor(() => {
      expect(container.textContent).toContain('The selected model cannot read audio.');
    });
    expect(container.querySelector('[data-phase="composer"]')).not.toBeNull();
    expect((container.querySelector('textarea') as HTMLTextAreaElement).value).toBe(
      'Keep this text',
    );
  });

  it('restores the submitted prompt when the turn is really cancelled', async () => {
    const onDispatchPrompt = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn().mockResolvedValue(undefined);
    const container = renderUi(
      <ThemeProvider>
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <CompanionApp
            initialPhase="composer"
            onDispatchPrompt={onDispatchPrompt}
            onCancel={onCancel}
          />
        </I18nProvider>
      </ThemeProvider>,
    );

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(textarea, 'Cancel this turn');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false, bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    });

    await vi.waitFor(() => {
      expect(container.querySelector('[data-phase="thinking"]')).not.toBeNull();
    });

    await act(async () => {
      (container.querySelector('[data-testid="companion-thinking"]') as HTMLElement).click();
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-phase="composer"]')).not.toBeNull();
    expect((container.querySelector('textarea') as HTMLTextAreaElement).value).toBe(
      'Cancel this turn',
    );
  });

  it('persists mute through IPC and reflects the stored preference', async () => {
    const setVoiceMuted = vi.fn().mockResolvedValue({
      ok: true,
      settings: { enabled: true, shortcut: 'Alt+Space', voiceMuted: true },
    });
    window.zavorthDesktop!.companion!.getSettings = vi.fn().mockResolvedValue({
      enabled: true,
      shortcut: 'Alt+Space',
      voiceMuted: true,
    });
    window.zavorthDesktop!.companion!.setVoiceMuted = setVoiceMuted;

    const container = renderUi(
      <ThemeProvider>
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <CompanionApp initialPhase="response" />
        </I18nProvider>
      </ThemeProvider>,
    );

    await vi.waitFor(() => {
      expect(
        container.querySelector(`button[aria-label="${EN_MESSAGES['companion.unmute']}"]`),
      ).not.toBeNull();
    });

    await act(async () => {
      (
        container.querySelector(
          `button[aria-label="${EN_MESSAGES['companion.unmute']}"]`,
        ) as HTMLButtonElement
      ).click();
    });

    await vi.waitFor(() => {
      expect(setVoiceMuted).toHaveBeenCalledWith(false);
    });
  });
});
