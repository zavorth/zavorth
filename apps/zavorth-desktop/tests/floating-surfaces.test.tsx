// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, ThemeProvider } from '@zavorth/ui';
import { SURFACE_IPC_CHANNELS } from '../src/core/contracts/IpcContracts';

vi.mock('electron', () => ({
  BrowserWindow: class {},
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  activateWakeIndicator,
  clearWakeIndicator,
  companionMessageStore,
  companionMoodStore,
  companionSurfaceStateStore,
  createDesktopSurfaceHost,
  desktopZavorthHost,
  getOrCreateFloatingSurface,
  hideFloatingSurface,
  hudSurfaceStateStore,
  isFloatingSurfaceActive,
  islandModeStore,
  islandMoodStore,
  islandSurfaceStateStore,
  islandViewStore,
  quickEntrySurfaceStateStore,
  setQuickEntrySubmitHandler,
  showFloatingSurface,
  submitQuickEntryPrompt,
  syncWakeIndicatorWithVoice,
  toggleFloatingSurface,
  wakeIndicatorSurfaceStateStore,
} from '../src/core/surfaces/FloatingSurfaceBus';
import {
  DesktopHudSurface,
  DesktopIslandSurface,
  FloatingSurfacesHost,
} from '../src/presentation/surfaces';

function renderNode(ui: React.ReactElement): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('Floating Surfaces Architecture (§15 F2 / ADR-007)', () => {
  beforeEach(() => {
    // Reset all surface states to hidden
    islandSurfaceStateStore.set('hidden');
    hudSurfaceStateStore.set('hidden');
    companionSurfaceStateStore.set('hidden');
    quickEntrySurfaceStateStore.set('hidden');
    wakeIndicatorSurfaceStateStore.set('hidden');
    islandModeStore.set('compact');
    islandViewStore.set('overview');
    islandMoodStore.set('working');
    companionMoodStore.set('idle');
    companionMessageStore.set('Ready to assist with your projects.');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('verifies ZavorthHost is the single window owner without BrowserWindow dependencies', async () => {
    const openedIds = new Set<string>();
    const host = createDesktopSurfaceHost({
      floatingSurfaces: {
        openSurface: async (spec) => {
          openedIds.add(spec.id);
          return { id: spec.id, ok: true };
        },
        closeSurface: async (id) => {
          openedIds.delete(id);
        },
        updateGeometry: async () => {},
        setAlwaysOnTop: async () => {},
        listOpenSurfaces: async () => Array.from(openedIds),
      },
    });
    expect(host.capabilities.kind).toBe('desktop');
    expect(host.capabilities.floatingSurfaces).toBeDefined();

    const controller = host.capabilities.floatingSurfaces!;
    const openRes = await controller.openSurface({
      id: 'surface-island',
      surfaceType: 'island',
      width: 640,
      height: 320,
    });
    expect(openRes).toEqual({ id: 'surface-island', ok: true });

    const openList = await controller.listOpenSurfaces?.();
    expect(openList).toContain('surface-island');

    await controller.closeSurface('surface-island');
    const closedList = await controller.listOpenSurfaces?.();
    expect(closedList).not.toContain('surface-island');
  });

  it('manages surface state machine transitions through FloatingSurfaceBus', () => {
    const islandInstance = getOrCreateFloatingSurface('island', desktopZavorthHost, {
      reducedMotion: true,
    });

    expect(islandSurfaceStateStore.get()).toBe('hidden');
    expect(isFloatingSurfaceActive('island')).toBe(false);

    showFloatingSurface('island');
    expect(islandSurfaceStateStore.get()).toBe('visible');
    expect(isFloatingSurfaceActive('island')).toBe(true);

    toggleFloatingSurface('island');
    expect(islandSurfaceStateStore.get()).toBe('hidden');
    expect(isFloatingSurfaceActive('island')).toBe(false);

    toggleFloatingSurface('island');
    expect(islandSurfaceStateStore.get()).toBe('visible');

    hideFloatingSurface('island');
    expect(islandSurfaceStateStore.get()).toBe('hidden');

    islandInstance.destroy();
  });

  it('integrates Voice Wake Indicator with detection and speech cycle', () => {
    getOrCreateFloatingSurface('wake-indicator', desktopZavorthHost, {
      reducedMotion: true,
    });

    activateWakeIndicator('hey zavorth');
    expect(wakeIndicatorSurfaceStateStore.get()).toBe('visible');

    syncWakeIndicatorWithVoice(true, 'listening', 'run tests');
    expect(wakeIndicatorSurfaceStateStore.get()).toBe('visible');

    clearWakeIndicator();
    expect(wakeIndicatorSurfaceStateStore.get()).toBe('hidden');
  });

  it('bridges Quick Entry submit to primary handler and closes surface only after acceptance', async () => {
    getOrCreateFloatingSurface('quick-entry', desktopZavorthHost, {
      reducedMotion: true,
    });

    const submitSpy = vi.fn(async () => true);
    setQuickEntrySubmitHandler(submitSpy);

    showFloatingSurface('quick-entry');
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');

    await expect(submitQuickEntryPrompt('Analyze system architecture', 'current')).resolves.toBe(true);
    expect(submitSpy).toHaveBeenCalledWith({
      text: 'Analyze system architecture',
      target: 'current',
    });
    expect(quickEntrySurfaceStateStore.get()).toBe('hidden');

    setQuickEntrySubmitHandler(null);
  });

  it('renders all 5 floating surfaces in DOM when active', () => {
    // Activate all 5 surfaces
    islandSurfaceStateStore.set('visible');
    hudSurfaceStateStore.set('visible');
    companionSurfaceStateStore.set('visible');
    quickEntrySurfaceStateStore.set('visible');
    wakeIndicatorSurfaceStateStore.set('visible');

    const view = renderNode(
      <I18nProvider locale="en">
        <ThemeProvider>
          <FloatingSurfacesHost />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(view.container.querySelector('[data-testid="floating-surface-island"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-hud"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-companion"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-quick-entry"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-wake-indicator"]')).not.toBeNull();

    view.unmount();
  });

  it('routes HUD prompts through the unified conversation service', async () => {
    const { setRendererGatewayClient } = await import('../src/core/gateway/RendererGatewayClient');
    const { chatSessionIdStore } = await import('../src/core/gateway/GatewayStores');
    const sendMessage = vi.fn(async () => ({ ok: true, sessionId: 'session-hud-1' }));
    chatSessionIdStore.set('session-hud-1');
    setRendererGatewayClient({ sendMessage } as never);
    hudSurfaceStateStore.set('visible');
    const view = renderNode(
      <I18nProvider locale="en">
        <DesktopHudSurface standalone />
      </I18nProvider>,
    );
    const input = view.container.querySelector('[data-testid="hud-composer-input"]') as HTMLInputElement;
    const submit = view.container.querySelector('[data-testid="hud-submit-button"]') as HTMLButtonElement;

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Review this room');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(submit.disabled).toBe(false);

    await act(async () => {
      submit.click();
      await Promise.resolve();
    });

    expect(sendMessage).toHaveBeenCalledTimes(1);
    setRendererGatewayClient(null);
    chatSessionIdStore.set(null);
    view.unmount();
  });

  it('does not render hidden surfaces in DOM', () => {
    islandSurfaceStateStore.set('hidden');
    hudSurfaceStateStore.set('hidden');
    companionSurfaceStateStore.set('hidden');
    quickEntrySurfaceStateStore.set('hidden');
    wakeIndicatorSurfaceStateStore.set('hidden');

    const view = renderNode(
      <I18nProvider locale="en">
        <ThemeProvider>
          <FloatingSurfacesHost />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(view.container.querySelector('[data-testid="floating-surface-island"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-hud"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-companion"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-quick-entry"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="floating-surface-wake-indicator"]')).toBeNull();

    view.unmount();
  });

  it('B1 native host contract: refuses silent {ok:true} outside Electron and supports SurfaceWindowManager lifecycle', async () => {
    const {
      ALL_DOCK_VIEWS,
      createDesktopSurfaceHost,
      ingestHudTranscriptLine,
      hudTranscriptStore,
      clearHudTranscript,
    } = await import('../src/core/surfaces/FloatingSurfaceBus');
    const { SurfaceWindowManager } = await import('../electron/surfaces/SurfaceWindowManager');

    // 1. All 18 DockViewTypes are exported
    expect(ALL_DOCK_VIEWS).toHaveLength(18);

    // 2. Outside Electron, native windowController returns explicit ok:false (never silent ok:true)
    const host = createDesktopSurfaceHost();
    const denied = await host.capabilities.floatingSurfaces!.openSurface({
      id: 'surface-island',
      surfaceType: 'island',
      width: 288,
      height: 64,
    });
    expect(denied.ok).toBe(false);

    // 3. SurfaceWindowManager creates, lists, updates geometry, sets alwaysOnTop, hides without destroying, and closes
    const events: { id: string; phase: string }[] = [];
    const manager = new SurfaceWindowManager({
      isDev: true,
      devServerUrl: 'http://127.0.0.1:5174',
      preloadPath: 'preload.cjs',
      distHtmlPath: 'index.html',
      onLifecycleEvent: (evt) => events.push(evt),
      createWindow: (opts) => {
        let bounds = { x: opts.x ?? 0, y: opts.y ?? 0, width: opts.width ?? 300, height: opts.height ?? 100 };
        let visible = Boolean(opts.show);
        let alwaysOnTop = Boolean(opts.alwaysOnTop);
        let destroyed = false;
        const handlers = new Map<string, Array<() => void>>();
        const emit = (ev: string) => (handlers.get(ev) ?? []).forEach((fn) => fn());
        return {
          setBounds: (b: typeof bounds) => { bounds = { ...bounds, ...b }; },
          getBounds: () => bounds,
          setAlwaysOnTop: (flag: boolean) => { alwaysOnTop = flag; },
          isAlwaysOnTop: () => alwaysOnTop,
          show: () => { visible = true; emit('show'); },
          hide: () => { visible = false; emit('hide'); },
          isVisible: () => visible,
          isFocused: () => visible,
          focus: () => { emit('focus'); },
          close: () => { destroyed = true; visible = false; emit('closed'); },
          isDestroyed: () => destroyed,
          on: (ev: string, fn: () => void) => {
            handlers.set(ev, [...(handlers.get(ev) ?? []), fn]);
          },
          once: (ev: string, fn: () => void) => {
            handlers.set(ev, [...(handlers.get(ev) ?? []), fn]);
          },
          loadURL: async () => {},
          loadFile: async () => {},
        } as unknown as import('electron').BrowserWindow;
      },
    });

    const opened = await manager.openSurface({ id: 'surface-hud', type: 'hud', width: 480, height: 320, x: 100, y: 120 });
    expect(opened.ok).toBe(true);
    expect(manager.listSurfaces().map((s) => s.id)).toEqual(['surface-hud']);

    const geom = manager.updateGeometry('surface-hud', { width: 520, height: 360, x: 140, y: 150 });
    expect(geom.ok).toBe(true);
    if (geom.ok) {
      expect(geom.bounds).toEqual({ x: 140, y: 150, width: 520, height: 360 });
    }

    const aot = manager.setAlwaysOnTop('surface-hud', false);
    expect(aot.ok).toBe(true);
    if (aot.ok) expect(aot.alwaysOnTop).toBe(false);

    // Transcript state persists while hidden without destruction
    clearHudTranscript();
    ingestHudTranscriptLine('line-1', 'HUD transcript preserved while hidden');
    const hidden = manager.hideSurface('surface-hud');
    expect(hidden.ok).toBe(true);
    if (hidden.ok) expect(hidden.visible).toBe(false);
    expect(manager.listSurfaces()).toHaveLength(1);
    expect(hudTranscriptStore.get()).toHaveLength(1);

    const closed = manager.closeSurface('surface-hud');
    expect(closed.ok).toBe(true);
    expect(manager.listSurfaces()).toHaveLength(0);
    expect(events.some((e) => e.phase === 'closed')).toBe(true);
  });

  it('B1 18 DockViewTypes render real view stages & actions, parent removes duplicate when natively owned, and child bootstraps payload', async () => {
    const {
      ALL_DOCK_VIEWS,
      bootstrapDedicatedSurfaceWindow,
      islandModeStore,
      islandSurfaceStateStore,
      islandViewPayloadStore,
      islandViewStore,
      setNativeOwnedSurface,
      surfaceActionLogStore,
    } = await import('../src/core/surfaces/FloatingSurfaceBus');

    islandSurfaceStateStore.set('visible');
    islandModeStore.set('expanded');
    surfaceActionLogStore.set([]);

    const view = renderNode(
      <I18nProvider locale="en">
        <DesktopIslandSurface />
      </I18nProvider>,
    );

    for (const dockView of ALL_DOCK_VIEWS) {
      act(() => {
        islandViewStore.set(dockView);
        islandViewPayloadStore.set({
          title: `Action ${dockView}`,
          detail: `Detail for ${dockView}`,
          progressPct: 42,
          options: ['Opt1', 'Opt2'],
          steps: ['Step 1'],
          query: 'search term',
          timerSec: 12,
        });
      });
      expect(view.container.querySelector(`[data-testid="island-view-${dockView}"]`)).not.toBeNull();
    }

    // Trigger real operator approval through DesktopIslandSurface -> SurfaceActionExecutor -> Gateway client
    const { setRendererGatewayClient } = await import('../src/core/gateway/RendererGatewayClient');
    const { chatSessionIdStore } = await import('../src/core/gateway/GatewayStores');
    const { executeSurfaceAction } = await import('../src/core/surfaces/SurfaceActionExecutor');
    const resolveApproval = vi.fn(async () => ({ ok: true }));
    const listApprovals = vi.fn(async () => ({ pending: [] }));
    setRendererGatewayClient({
      resolveApproval,
      listApprovals,
    } as never);
    chatSessionIdStore.set('session-b1');

    const prevDesktop = window.zavorthDesktop;
    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: async (channel: string, ...args: unknown[]) => {
        if (channel === SURFACE_IPC_CHANNELS.ACTION) {
          return executeSurfaceAction(args[0] as never);
        }
        if (channel === SURFACE_IPC_CHANNELS.GET_BOOTSTRAP) {
          return { id: 'surface-island', type: 'island', payload: { view: 'approval' } };
        }
        return { ok: true };
      },
      ipcSend: async () => {},
      ipcOn: () => () => {},
      ipcOff: () => {},
    };

    act(() => {
      islandViewStore.set('approval');
      islandViewPayloadStore.set({ approvalId: 'approval-real-1', sessionId: 'session-b1' });
    });
    const approveBtn = view.container.querySelector('[data-testid="island-action-approve"]') as HTMLButtonElement;
    expect(approveBtn).not.toBeNull();
    await act(async () => {
      approveBtn.click();
      await vi.waitFor(() => expect(resolveApproval).toHaveBeenCalledTimes(1));
    });
    expect(resolveApproval).toHaveBeenCalledWith({
      approvalId: 'approval-real-1',
      decision: 'approve',
      sessionId: 'session-b1',
    });
    expect(islandViewStore.get()).toBe('overview');
    setRendererGatewayClient(null);
    view.unmount();

    // Parent window removes duplicate copy when surface is natively owned
    act(() => {
      islandSurfaceStateStore.set('visible');
      setNativeOwnedSurface('island', true);
    });
    const parentView = renderNode(
      <I18nProvider locale="en">
        <FloatingSurfacesHost />
      </I18nProvider>,
    );
    expect(parentView.container.querySelector('[data-testid="floating-surface-island"]')).toBeNull();
    act(() => {
      setNativeOwnedSurface('island', false);
    });
    parentView.unmount();

    // Dedicated child window bootstrap hydrates visibility & payload
    islandSurfaceStateStore.set('hidden');
    await bootstrapDedicatedSurfaceWindow('island', 'surface-island');
    expect(islandSurfaceStateStore.get()).toBe('visible');
    window.zavorthDesktop = prevDesktop;
  });

  it('renders the Companion spotlight surface with real capture and a streamed response', async () => {
    const { companionSurfaceStateStore } = await import('../src/core/surfaces/FloatingSurfaceBus');
    const { DesktopCompanionSurface } = await import(
      '../src/presentation/surfaces/DesktopCompanionSurface'
    );

    companionSurfaceStateStore.set('visible');

    let eventListener: ((event: unknown) => void) | null = null;
    const dispatchPrompt = vi.fn(async () => ({ ok: true }));
    const captureScreen = vi.fn(async () => ({
      ok: true,
      data: {
        captureId: 'capture-1',
        thumbnailDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        byteSize: 42,
      },
    }));

    const prevDesktop = window.zavorthDesktop;
    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: async () => ({ ok: true }),
      ipcSend: async () => {},
      ipcOn: () => () => {},
      ipcOff: () => {},
      companion: {
        summon: vi.fn(),
        dismiss: vi.fn(),
        toggle: vi.fn(),
        resize: vi.fn(),
        getState: vi.fn(async () => ({ visible: true, bounds: null })),
        dispatchPrompt,
        reportDispatchResult: vi.fn(),
        cancel: vi.fn(async () => ({ ok: true })),
        captureScreen,
        readCapture: vi.fn(),
        getSettings: vi.fn(async () => ({
          enabled: true,
          shortcut: 'Alt+Space',
          voiceMuted: false,
        })),
        updateSettings: vi.fn(),
        setVoiceMuted: vi.fn(async () => ({
          ok: true,
          settings: { enabled: true, shortcut: 'Alt+Space', voiceMuted: false },
        })),
        openInZavorth: vi.fn(async () => ({ ok: true })),
        pushEvent: vi.fn(),
        onEvent: vi.fn((cb: (event: unknown) => void) => {
          eventListener = cb;
          return () => {
            eventListener = null;
          };
        }),
        onContext: vi.fn(() => () => {}),
        onCancel: vi.fn(() => () => {}),
        onVoiceMuted: vi.fn(() => () => {}),
        onAction: vi.fn(() => () => {}),
      },
    } as unknown as Window['zavorthDesktop'];

    const view = renderNode(
      <I18nProvider locale="en">
        <ThemeProvider>
          <DesktopCompanionSurface standalone />
        </ThemeProvider>
      </I18nProvider>,
    );

    const root = view.container.querySelector('[data-testid="floating-surface-companion"]');
    expect(root).not.toBeNull();
    const card = view.container.querySelector('[data-testid="companion-legacy-surface"]');
    expect(card?.getAttribute('data-phase')).toBe('composer');
    expect(view.container.textContent).not.toContain('Review code');
    expect(view.container.textContent).not.toContain('Summarize turn');

    await act(async () => {
      (view.container.querySelector('[data-testid="companion-attach-trigger"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (view.container.querySelector('[data-testid="companion-capture-screen"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(captureScreen).toHaveBeenCalledTimes(1);
    expect(card?.getAttribute('data-has-att')).toBe('true');

    const textarea = view.container.querySelector('[data-testid="companion-input"]') as HTMLTextAreaElement;
    const setTextareaValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    act(() => {
      setTextareaValue.call(textarea, 'Inspect visible screen');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      (view.container.querySelector('[data-testid="companion-submit"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });

    expect(dispatchPrompt).toHaveBeenCalledTimes(1);
    expect(dispatchPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: 'Inspect visible screen',
        attachments: [
          expect.objectContaining({ captureId: 'capture-1', mimeType: 'image/png' }),
        ],
      }),
    );
    expect(card?.getAttribute('data-phase')).toBe('thinking');

    act(() => {
      eventListener?.({ type: 'token', token: 'Companion live answer' });
    });
    expect(card?.getAttribute('data-phase')).toBe('response');
    expect(
      view.container.querySelector('[data-testid="companion-response-body"]')?.textContent,
    ).toContain('Companion live answer');

    window.zavorthDesktop = prevDesktop;
    view.unmount();
  });
});
