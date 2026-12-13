// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider, ThemeProvider } from '@zavorth/ui';
import {
  IPC_CHANNELS,
  SURFACE_IPC_CHANNELS,
  type QuickEntryHostStatus,
} from '../src/core/contracts/IpcContracts';
import { FloatingSurfacesHost } from '../src/presentation/surfaces/FloatingSurfacesHost';
import { DesktopQuickEntrySurface } from '../src/presentation/surfaces/DesktopQuickEntrySurface';
import {
  companionSurfaceStateStore,
  getOrCreateFloatingSurface,
  nativeOwnedSurfacesStore,
  quickEntryConnectedStore,
  quickEntrySessionsStore,
  quickEntrySurfaceStateStore,
  quickEntryTargetStore,
  setQuickEntrySubmitHandler,
  showFloatingSurface,
  submitQuickEntryPrompt,
} from '../src/core/surfaces/FloatingSurfaceBus';
import { startQuickEntryBridge } from '../src/core/surfaces/QuickEntryBridge';
import { syncGatewayConnectionState } from '../src/core/gateway/GatewayStores';
import { gatewayStatusStore, hudModeStore } from '../src/core/shell/LayoutBus';
import { reducedMotionStore } from '../src/core/surfaces/ReducedMotionDetector';
import {
  DOMAIN_PANEL_DEFINITIONS,
  ManagedDomainPanel,
} from '../src/presentation/zones/settings/panels/ManagedDomainPanels';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalDesktop = window.zavorthDesktop;
const roots: Root[] = [];
let listeners: Map<string, (payload?: unknown) => void>;
let ipcInvoke: ReturnType<typeof vi.fn>;

function render(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => root.render(ui));
  return container;
}

beforeEach(() => {
  listeners = new Map();
  ipcInvoke = vi.fn(async () => ({ ok: true }));
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke,
    ipcSend: async () => {},
    ipcOn: (channel: string, callback: (payload?: unknown) => void) => {
      listeners.set(channel, callback);
      return () => listeners.delete(channel);
    },
    ipcOff: () => {},
  };
  reducedMotionStore.set(true);
  getOrCreateFloatingSurface('quick-entry').restore('hidden');
  quickEntrySurfaceStateStore.set('hidden');
  quickEntryConnectedStore.set(false);
  quickEntrySessionsStore.set([]);
  quickEntryTargetStore.set('current');
  companionSurfaceStateStore.set('hidden');
  nativeOwnedSurfacesStore.set([]);
  hudModeStore.set(false);
  gatewayStatusStore.set({
    connected: false,
    url: '',
    activePort: 0,
    mode: 'disconnected',
  });
  syncGatewayConnectionState('disconnected');
});

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
  window.zavorthDesktop = originalDesktop;
  setQuickEntrySubmitHandler(null);
  vi.restoreAllMocks();
});

describe('Quick Entry renderer integration', () => {
  it('toggles the real surface when the native global shortcut activates', () => {
    render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ThemeProvider>
          <FloatingSurfacesHost />
        </ThemeProvider>
      </I18nProvider>,
    );

    act(() => listeners.get(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_ACTIVATED)?.());
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');

    act(() => listeners.get(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_ACTIVATED)?.());
    expect(quickEntrySurfaceStateStore.get()).toBe('hidden');
  });

  it('round-trips child dismissal through the parent and reopens on the next global shortcut', async () => {
    nativeOwnedSurfacesStore.set(['quick-entry']);
    render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ThemeProvider>
          <FloatingSurfacesHost />
        </ThemeProvider>
      </I18nProvider>,
    );

    await act(async () => {
      listeners.get(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_ACTIVATED)?.();
      await Promise.resolve();
    });
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');

    await act(async () => {
      listeners.get(SURFACE_IPC_CHANNELS.ACTION_EVENT)?.({
        id: 'surface-quick-entry',
        requestId: 'child-dismiss-1',
        type: 'quick-entry',
        action: 'quick-entry-dismiss',
      });
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(quickEntrySurfaceStateStore.get()).toBe('hidden'));

    await act(async () => {
      listeners.get(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_ACTIVATED)?.();
      await Promise.resolve();
    });
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');

    const visibilityUpdates = ipcInvoke.mock.calls
      .filter(([channel]) => channel === SURFACE_IPC_CHANNELS.UPDATE_PAYLOAD)
      .map(([, payload]) => (payload as { payload: { visible?: boolean } }).payload.visible);
    expect(visibilityUpdates).toContain(false);
    expect(visibilityUpdates.at(-1)).toBe(true);
    expect(ipcInvoke).toHaveBeenCalledWith(SURFACE_IPC_CHANNELS.ACTION_RESULT, {
      requestId: 'child-dismiss-1',
      result: { ok: true, id: 'surface-quick-entry' },
    });
  });

  it('gates Quick Entry submission on the authoritative Gateway connection', async () => {
    const onSubmit = vi.fn(async () => true);
    showFloatingSurface('quick-entry');
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <FloatingSurfacesHost />
      </I18nProvider>,
    );
    // The production host mounts the real Quick Entry bridge in an effect;
    // install the spy after mount so this test measures connection gating,
    // not bridge ownership.
    setQuickEntrySubmitHandler(onSubmit);
    const input = container.querySelector('[data-testid="quick-entry-input"]') as HTMLInputElement;
    const submit = container.querySelector('[data-testid="quick-entry-submit-button"]') as HTMLButtonElement;
    const form = container.querySelector('form')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

    expect(input.disabled).toBe(true);
    expect(input.placeholder).toBe(EN_MESSAGES['quickEntry.disconnected']);
    expect(container.querySelector('[data-testid="quick-entry-target-select"]')).toHaveProperty('disabled', true);

    act(() => {
      setValue.call(input, 'Review this workspace');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(submit.disabled).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');

    act(() => {
      gatewayStatusStore.set({
        connected: true,
        url: 'ws://127.0.0.1:18789',
        activePort: 18789,
        mode: 'live-gateway',
      });
    });
    expect(input.disabled).toBe(false);
    expect(submit.disabled).toBe(false);

    await act(async () => submit.click());
    expect(onSubmit).toHaveBeenCalledWith({ text: 'Review this workspace', target: 'current' });
    await vi.waitFor(() => expect(quickEntrySurfaceStateStore.get()).toBe('hidden'));
  });

  for (const outcome of ['rejection', 'exception'] as const) {
    it(`keeps the draft and reports a ${outcome} before a successful retry`, async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      setQuickEntrySubmitHandler(vi.fn(async () => {
        if (outcome === 'exception') throw new Error('Delivery transport unavailable');
        return false;
      }));
      gatewayStatusStore.set({
        connected: true,
        url: 'ws://127.0.0.1:18789',
        activePort: 18789,
        mode: 'live-gateway',
      });
      showFloatingSurface('quick-entry');
      const container = render(
        <I18nProvider locale="en" catalog={EN_MESSAGES}>
          <DesktopQuickEntrySurface />
        </I18nProvider>,
      );
      const input = container.querySelector('[data-testid="quick-entry-input"]') as HTMLInputElement;
      const submit = container.querySelector('[data-testid="quick-entry-submit-button"]') as HTMLButtonElement;
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      act(() => {
        setValue.call(input, 'Keep this draft');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });

      await act(async () => {
        submit.click();
        await Promise.resolve();
      });

      await vi.waitFor(() => {
        expect(container.querySelector('[data-testid="quick-entry-submit-error"]')?.textContent)
          .toBe(EN_MESSAGES['surface.error.promptRejected']);
      });
      expect(input.value).toBe('Keep this draft');
      expect(quickEntrySurfaceStateStore.get()).toBe('visible');
      expect(submit.disabled).toBe(false);

      setQuickEntrySubmitHandler(async () => true);
      await act(async () => submit.click());
      await vi.waitFor(() => expect(quickEntrySurfaceStateStore.get()).toBe('hidden'));
    });
  }

  it('routes primary-window Quick Entry prompts through the production conversation bridge', async () => {
    const { setRendererGatewayClient } = await import('../src/core/gateway/RendererGatewayClient');
    const { chatSessionIdStore } = await import('../src/core/gateway/GatewayStores');
    const sendMessage = vi.fn(async () => ({ ok: true, sessionId: 'session-quick-entry' }));
    setRendererGatewayClient({ sendMessage } as never);
    chatSessionIdStore.set('session-quick-entry');
    const stop = startQuickEntryBridge();

    try {
      gatewayStatusStore.set({
        connected: true,
        url: 'ws://127.0.0.1:18789',
        activePort: 18789,
        mode: 'live-gateway',
      });
      syncGatewayConnectionState('connected');
      expect(quickEntryConnectedStore.get()).toBe(true);
      showFloatingSurface('quick-entry');
      const delivery = submitQuickEntryPrompt('Ship the verified fix', 'current');

      await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: 'session-quick-entry',
          message: 'Ship the verified fix',
        }),
      );
      await expect(delivery).resolves.toBe(true);
      expect(quickEntrySurfaceStateStore.get()).toBe('hidden');
    } finally {
      stop();
      setRendererGatewayClient(null);
      chatSessionIdStore.set(null);
    }
  });

  it('relays a standalone child submit with its pushed session target', async () => {
    quickEntryConnectedStore.set(true);
    quickEntrySessionsStore.set([{ id: 'session-child', title: 'Child target' }]);
    showFloatingSurface('quick-entry');
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <DesktopQuickEntrySurface standalone />
      </I18nProvider>,
    );
    const input = container.querySelector('[data-testid="quick-entry-input"]') as HTMLInputElement;
    const select = container.querySelector('[data-testid="quick-entry-target-select"]') as HTMLSelectElement;
    const submit = container.querySelector('[data-testid="quick-entry-submit-button"]') as HTMLButtonElement;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const setSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;

    expect(input.disabled).toBe(false);
    expect(select.textContent).toContain('Child target');
    act(() => {
      setInputValue.call(input, 'Inspect from the child window');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      setSelectValue.call(select, 'session-child');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      submit.click();
      await Promise.resolve();
    });

    await vi.waitFor(() => expect(ipcInvoke).toHaveBeenCalledWith(
      SURFACE_IPC_CHANNELS.ACTION,
      expect.objectContaining({
        type: 'quick-entry',
        action: 'quick-entry-submit',
        data: { text: 'Inspect from the child window', target: 'session-child' },
      }),
    ));
    expect(quickEntrySurfaceStateStore.get()).toBe('hidden');
  });

  it('keeps a standalone child draft visible after rejection and clears it only after acceptance', async () => {
    quickEntryConnectedStore.set(true);
    showFloatingSurface('quick-entry');
    ipcInvoke.mockImplementation(async (channel: string) => channel === SURFACE_IPC_CHANNELS.ACTION
      ? { ok: false, id: 'surface-quick-entry', error: 'surface.prompt_rejected' }
      : { ok: true });
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <DesktopQuickEntrySurface standalone />
      </I18nProvider>,
    );
    const input = container.querySelector('[data-testid="quick-entry-input"]') as HTMLInputElement;
    const submit = container.querySelector('[data-testid="quick-entry-submit-button"]') as HTMLButtonElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setValue.call(input, 'Do not drop the child draft');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      submit.click();
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="quick-entry-submit-error"]')).not.toBeNull();
    });
    expect(input.value).toBe('Do not drop the child draft');
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');

    ipcInvoke.mockImplementation(async () => ({ ok: true, id: 'surface-quick-entry' }));
    await act(async () => submit.click());
    await vi.waitFor(() => expect(quickEntrySurfaceStateStore.get()).toBe('hidden'));
  });

  it('relays a standalone child dismissal before reconciling its local visibility', async () => {
    quickEntryConnectedStore.set(true);
    showFloatingSurface('quick-entry');
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <DesktopQuickEntrySurface standalone />
      </I18nProvider>,
    );
    const input = container.querySelector('[data-testid="quick-entry-input"]') as HTMLInputElement;

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    await vi.waitFor(() => expect(quickEntrySurfaceStateStore.get()).toBe('hidden'));
    expect(ipcInvoke).toHaveBeenCalledWith(
      SURFACE_IPC_CHANNELS.ACTION,
      expect.objectContaining({
        type: 'quick-entry',
        action: 'quick-entry-dismiss',
      }),
    );
  });

  it('does not bypass native Quick Entry activation with a hard-coded local hotkey', () => {
    render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ThemeProvider>
          <FloatingSurfacesHost />
        </ThemeProvider>
      </I18nProvider>,
    );

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', {
        code: 'Space',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      }));
    });
    expect(quickEntrySurfaceStateStore.get()).toBe('hidden');

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', {
        code: 'KeyM',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      }));
    });
    expect(companionSurfaceStateStore.get()).toBe('visible');
  });

  it('does not overwrite a user edit when delayed host hydration completes', async () => {
    let resolveStatus!: (status: QuickEntryHostStatus) => void;
    const statusPromise = new Promise<QuickEntryHostStatus>((resolve) => {
      resolveStatus = resolve;
    });
    ipcInvoke.mockImplementation((channel: string) => {
      if (channel === IPC_CHANNELS.SYSTEM_QUICK_ENTRY_STATUS) return statusPromise;
      return Promise.resolve(null);
    });
    const definition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === 'execution')!;
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={definition} />
      </I18nProvider>,
    );
    const input = container.querySelector('[data-testid="host-quick-entry-shortcut"]') as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setValue.call(input, 'CommandOrControl+Shift+K');
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => {
      resolveStatus({
        enabled: true,
        shortcut: 'CommandOrControl+Shift+J',
        registered: true,
      });
      await statusPromise;
      await Promise.resolve();
    });

    expect(input.value).toBe('CommandOrControl+Shift+K');
  });

  it('hydrates the host shortcut and restores it when the replacement is rejected', async () => {
    const confirmed: QuickEntryHostStatus = {
      enabled: true,
      shortcut: 'CommandOrControl+Shift+J',
      registered: true,
    };
    ipcInvoke.mockImplementation(async (channel: string) => {
      if (channel === IPC_CHANNELS.SYSTEM_QUICK_ENTRY_STATUS) return confirmed;
      if (channel === IPC_CHANNELS.SYSTEM_QUICK_ENTRY_SET) {
        return { ...confirmed, errorCode: 'quick_entry.registration_failed' };
      }
      return null;
    });
    const definition = DOMAIN_PANEL_DEFINITIONS.find((panel) => panel.id === 'execution')!;
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={definition} />
      </I18nProvider>,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const input = container.querySelector('[data-testid="host-quick-entry-shortcut"]') as HTMLInputElement;
    expect(input.value).toBe(confirmed.shortcut);
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setValue.call(input, 'CommandOrControl+Shift+K');
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      (container.querySelector('[data-testid="host-quick-entry-apply"]') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(ipcInvoke).toHaveBeenCalledWith(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_SET, {
      enabled: true,
      shortcut: 'CommandOrControl+Shift+K',
    });
    expect(input.value).toBe(confirmed.shortcut);
    expect(container.querySelector('[data-testid="host-quick-entry-error"]')).not.toBeNull();
    expect(container.textContent).toContain(confirmed.shortcut);
  });
});
