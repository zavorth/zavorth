// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GatewayClient } from '@zavorth/gateway-client-core';
import { I18nProvider } from '@zavorth/ui';
import {
  IPC_CHANNELS,
  SURFACE_IPC_CHANNELS,
  type SurfaceActionDispatch,
  type SurfaceActionResult,
  type SurfaceOperationResult,
} from '../src/core/contracts/IpcContracts';
import {
  applySurfaceBootstrapPayload,
  bootstrapDedicatedSurfaceWindow,
  dispatchSurfaceAction,
  isFloatingSurfaceActive,
  islandModeStore,
  islandViewPayloadStore,
  islandViewStore,
  nativeOwnedSurfacesStore,
  quickEntryConnectedStore,
  quickEntrySessionsStore,
  quickEntrySurfaceStateStore,
  quickEntryTargetStore,
  setNativeOwnedSurface,
  startNativeSurfaceSynchronization,
  surfaceActionErrorStore,
  surfaceActionLogStore,
  surfaceActionPendingStore,
  surfaceSyncErrorStore,
} from '../src/core/surfaces/FloatingSurfaceBus';
import { executeSurfaceAction } from '../src/core/surfaces/SurfaceActionExecutor';
import { registerSurfaceServerRequest } from '../src/core/surfaces/SurfaceServerRequests';
import {
  approvalsStore,
  chatSessionIdStore,
  resetGatewayBoundStoresForProfileSwitch,
} from '../src/core/gateway/GatewayStores';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import { FloatingSurfacesHost } from '../src/presentation/surfaces/FloatingSurfacesHost';
import { sessionsStore } from '../src/core/session/SessionBus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type IpcListener = (...args: unknown[]) => void;

const originalDesktop = window.zavorthDesktop;
const roots: Root[] = [];

function installDesktop(
  invoke: (channel: string, payload?: unknown) => Promise<unknown> = async () => ({ ok: true }),
): Map<string, IpcListener> {
  const listeners = new Map<string, IpcListener>();
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke: async (channel: string, ...args: unknown[]) => invoke(channel, args[0]),
    ipcSend: async () => {},
    ipcOn: (channel: string, listener: IpcListener) => {
      listeners.set(channel, listener);
      return () => listeners.delete(channel);
    },
    ipcOff: (channel: string) => listeners.delete(channel),
  };
  return listeners;
}

function dispatch(data?: Readonly<Record<string, unknown>>): SurfaceActionDispatch {
  return {
    id: 'surface-island',
    requestId: 'native-request-1',
    type: 'island',
    action: 'dismiss-error',
    data,
  };
}

beforeEach(() => {
  localStorage.clear();
  resetGatewayBoundStoresForProfileSwitch();
  sessionsStore.set([]);
  islandModeStore.set('expanded');
  islandViewStore.set('error');
  islandViewPayloadStore.set({ detail: 'Original failure' });
  nativeOwnedSurfacesStore.set([]);
  quickEntryConnectedStore.set(false);
  quickEntrySessionsStore.set([]);
  quickEntryTargetStore.set('current');
  surfaceActionLogStore.set([]);
  surfaceActionPendingStore.set(false);
  surfaceActionErrorStore.set(null);
  surfaceSyncErrorStore.set(null);
  installDesktop();
});

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => root.unmount());
  }
  document.body.innerHTML = '';
  setRendererGatewayClient(null);
  resetGatewayBoundStoresForProfileSwitch();
  window.zavorthDesktop = originalDesktop;
  vi.restoreAllMocks();
});

describe('Native Island action and synchronization behavior', () => {
  it('dispatches the displayed approval context and resolves the authoritative server request', async () => {
    const serverResponse = registerSurfaceServerRequest('server-approval-1', 'approval');
    islandViewStore.set('approval');
    islandViewPayloadStore.set({
      approvalId: 'approval-1',
      serverRequestId: 'server-approval-1',
      sessionId: 'session-1',
    });
    installDesktop(async (channel, payload) => {
      if (channel === SURFACE_IPC_CHANNELS.ACTION) {
        return executeSurfaceAction(payload as SurfaceActionDispatch);
      }
      return { ok: true };
    });

    const acknowledgement = await dispatchSurfaceAction('island', 'approve');

    expect(acknowledgement).toEqual({ ok: true, id: 'surface-island' });
    await expect(serverResponse).resolves.toEqual({ choice: 'allow', decision: 'allow', scope: 'once' });
    expect(surfaceActionLogStore.get()[0]?.data).toMatchObject({
      approvalId: 'approval-1',
      serverRequestId: 'server-approval-1',
      sessionId: 'session-1',
    });
    expect(islandViewStore.get()).toBe('overview');
    expect(islandViewPayloadStore.get()).toEqual({});
    expect(surfaceActionPendingStore.get()).toBe(false);
    expect(surfaceActionErrorStore.get()).toBeNull();
  });

  it('resolves a gateway approval and refreshes the authoritative approval queue', async () => {
    const resolveApproval = vi.fn(async () => ({ ok: true }));
    const listApprovals = vi.fn(async () => ({ pending: [{ id: 'approval-next' }] }));
    setRendererGatewayClient({
      resolveApproval,
      listApprovals,
    } as unknown as GatewayClient);
    chatSessionIdStore.set('session-1');
    islandViewStore.set('approval');
    islandViewPayloadStore.set({ approvalId: 'approval-1', sessionId: 'session-1' });
    installDesktop(async (channel, payload) => channel === SURFACE_IPC_CHANNELS.ACTION
      ? executeSurfaceAction(payload as SurfaceActionDispatch)
      : { ok: true });

    const result = await dispatchSurfaceAction('island', 'deny');

    expect(result.ok).toBe(true);
    expect(resolveApproval).toHaveBeenCalledExactlyOnceWith({
      approvalId: 'approval-1',
      decision: 'reject',
      sessionId: 'session-1',
    });
    expect(listApprovals).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session-1', limit: 50 });
    expect(approvalsStore.get()).toEqual([{ id: 'approval-next' }]);
    expect(islandViewStore.get()).toBe('overview');
  });

  it('sends an Island prompt through the active gateway session before reporting success', async () => {
    const sendMessage = vi.fn(async () => ({ ok: true, sessionId: 'session-1' }));
    setRendererGatewayClient({ sendMessage } as unknown as GatewayClient);
    chatSessionIdStore.set('session-1');
    islandViewStore.set('prompt');
    installDesktop(async (channel, payload) => channel === SURFACE_IPC_CHANNELS.ACTION
      ? executeSurfaceAction(payload as SurfaceActionDispatch)
      : { ok: true });

    const result = await dispatchSurfaceAction('island', 'submit-prompt', { text: 'Inspect the workspace' });

    expect(result.ok).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-1',
        message: 'Inspect the workspace',
      }),
    );
    expect(islandViewStore.get()).toBe('overview');
  });

  it('hydrates Quick Entry backend truth and dismisses a bootstrapped child without showing it first', async () => {
    const sendMessage = vi.fn(async () => ({ ok: true, sessionId: 'session-quick' }));
    const nativeMutations: string[] = [];
    setRendererGatewayClient({ sendMessage } as unknown as GatewayClient);
    installDesktop(async (channel, payload) => {
      if (channel === SURFACE_IPC_CHANNELS.OPEN || channel === SURFACE_IPC_CHANNELS.HIDE) {
        nativeMutations.push(channel);
      }
      if (channel === SURFACE_IPC_CHANNELS.GET_BOOTSTRAP) {
        return {
          id: 'surface-quick-entry',
          type: 'quick-entry',
          payload: {
            connected: true,
            target: 'session-quick',
            sessions: [{ id: 'session-quick', title: 'Quick target' }],
            visible: true,
          },
        };
      }
      if (channel === SURFACE_IPC_CHANNELS.ACTION) {
        return executeSurfaceAction(payload as SurfaceActionDispatch);
      }
      return { ok: true };
    });

    const stop = await bootstrapDedicatedSurfaceWindow('quick-entry', 'surface-quick-entry');
    expect(quickEntryConnectedStore.get()).toBe(true);
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');
    expect(isFloatingSurfaceActive('quick-entry')).toBe(true);
    expect(nativeMutations).not.toContain(SURFACE_IPC_CHANNELS.OPEN);
    expect(quickEntryTargetStore.get()).toBe('session-quick');
    expect(quickEntrySessionsStore.get()).toEqual([{ id: 'session-quick', title: 'Quick target' }]);

    const result = await dispatchSurfaceAction('quick-entry', 'quick-entry-submit', {
      text: 'Review the selected session',
      target: quickEntryTargetStore.get(),
    });

    expect(result).toEqual({ ok: true, id: 'surface-quick-entry' });
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-quick',
        message: 'Review the selected session',
      }),
    );

    await vi.waitFor(() => {
      expect(quickEntrySurfaceStateStore.get()).toBe('hidden');
      expect(nativeMutations).toContain(SURFACE_IPC_CHANNELS.HIDE);
    });
    expect(isFloatingSurfaceActive('quick-entry')).toBe(false);

    applySurfaceBootstrapPayload('quick-entry', { visible: true });
    expect(quickEntrySurfaceStateStore.get()).toBe('visible');
    expect(nativeMutations.filter((channel) => channel === SURFACE_IPC_CHANNELS.OPEN)).toHaveLength(0);
    expect(nativeMutations.filter((channel) => channel === SURFACE_IPC_CHANNELS.HIDE)).toHaveLength(1);
    stop();
  });

  it('creates and addresses a real Gateway session for the Quick Entry new target', async () => {
    const createSession = vi.fn(async () => ({ sessionId: 'session-new-quick' }));
    const sendMessage = vi.fn(async () => ({ ok: true, sessionId: 'session-new-quick' }));
    setRendererGatewayClient({ createSession, sendMessage } as unknown as GatewayClient);
    installDesktop(async (channel, payload) => {
      if (channel === SURFACE_IPC_CHANNELS.ACTION) {
        return executeSurfaceAction(payload as SurfaceActionDispatch);
      }
      return { ok: true };
    });

    const result = await dispatchSurfaceAction('quick-entry', 'quick-entry-submit', {
      text: 'Start a fresh investigation',
      target: 'new',
    });

    expect(result).toEqual({ ok: true, id: 'surface-quick-entry' });
    expect(createSession).toHaveBeenCalledWith({ title: 'New Session', kind: 'chat' });
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-new-quick',
        message: 'Start a fresh investigation',
      }),
    );
    expect(sessionsStore.get().map((session) => session.id)).toContain('session-new-quick');
  });

  it('keeps the prompt view and exposes a structured failure when the gateway rejects it', async () => {
    const sendMessage = vi.fn(async () => ({ ok: false, sessionId: 'session-1' }));
    setRendererGatewayClient({ sendMessage } as unknown as GatewayClient);
    chatSessionIdStore.set('session-1');
    islandViewStore.set('prompt');
    installDesktop(async (channel, payload) => channel === SURFACE_IPC_CHANNELS.ACTION
      ? executeSurfaceAction(payload as SurfaceActionDispatch)
      : { ok: true });

    const result = await dispatchSurfaceAction('island', 'submit-prompt', { text: 'Do not lose me' });

    expect(result).toEqual({ ok: false, id: 'surface-island', error: 'surface.prompt_rejected' });
    expect(islandViewStore.get()).toBe('prompt');
    expect(surfaceActionErrorStore.get()).toBe('surface.action_failed');
  });

  it('acknowledges native child events with the same request ID after real domain execution', async () => {
    const acknowledgements: SurfaceActionResult[] = [];
    const listeners = installDesktop(async (channel, payload) => {
      if (channel === SURFACE_IPC_CHANNELS.ACTION_RESULT) {
        acknowledgements.push(payload as SurfaceActionResult);
      }
      return { ok: true };
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    roots.push(root);
    act(() => {
      root.render(<I18nProvider locale="en"><FloatingSurfacesHost /></I18nProvider>);
    });
    const nativeEvent = dispatch();

    await act(async () => {
      listeners.get(SURFACE_IPC_CHANNELS.ACTION_EVENT)?.(nativeEvent);
      await vi.waitFor(() => expect(acknowledgements).toHaveLength(1));
    });

    expect(acknowledgements[0]).toEqual({
      requestId: 'native-request-1',
      result: { ok: true, id: 'surface-island' },
    });
    expect(islandViewStore.get()).toBe('overview');
    expect(islandViewPayloadStore.get()).toEqual({});
  });

  it('publishes successive Island state updates to the native child and surfaces sync failures', async () => {
    const updates: { view?: string; viewPayload?: unknown }[] = [];
    installDesktop(async (channel, payload) => {
      if (channel === SURFACE_IPC_CHANNELS.UPDATE_PAYLOAD) {
        const request = payload as { payload: { view?: string; viewPayload?: unknown } };
        updates.push(request.payload);
        return { ok: true, id: 'surface-island' } satisfies SurfaceOperationResult;
      }
      return { ok: true };
    });
    setNativeOwnedSurface('island', true);
    const stop = startNativeSurfaceSynchronization();
    updates.length = 0;

    islandViewStore.set('uploading');
    islandViewPayloadStore.set({ progressPct: 17 });
    islandViewPayloadStore.set({ progressPct: 84 });

    await vi.waitFor(() => expect(updates).toHaveLength(3));
    expect(updates[1]).toMatchObject({ view: 'uploading', viewPayload: { progressPct: 17 } });
    expect(updates[2]).toMatchObject({ view: 'uploading', viewPayload: { progressPct: 84 } });
    expect(surfaceSyncErrorStore.get()).toBeNull();
    stop();
  });

  it('hydrates a dedicated child and applies continuous native payload messages until unsubscribed', async () => {
    const listeners = installDesktop(async (channel) => {
      if (channel === SURFACE_IPC_CHANNELS.GET_BOOTSTRAP) {
        return {
          id: 'surface-island',
          type: 'island',
          payload: {
            mode: 'expanded',
            view: 'uploading',
            viewPayload: { progressPct: 10 },
          },
        };
      }
      return { ok: true };
    });

    const stop = await bootstrapDedicatedSurfaceWindow('island', 'surface-island');
    expect(islandViewStore.get()).toBe('uploading');
    expect(islandViewPayloadStore.get()).toEqual({ progressPct: 10 });

    listeners.get(SURFACE_IPC_CHANNELS.PAYLOAD_UPDATED)?.({
      id: 'surface-island',
      type: 'island',
      payload: { view: 'uploading', viewPayload: { progressPct: 65 } },
    });
    listeners.get(SURFACE_IPC_CHANNELS.PAYLOAD_UPDATED)?.({
      id: 'surface-island',
      type: 'island',
      payload: { view: 'result', viewPayload: { title: 'Upload complete', progressPct: 100 } },
    });

    expect(islandViewStore.get()).toBe('result');
    expect(islandViewPayloadStore.get()).toEqual({ title: 'Upload complete', progressPct: 100 });
    stop();
    expect(listeners.has(SURFACE_IPC_CHANNELS.PAYLOAD_UPDATED)).toBe(false);
  });

  it('does not acknowledge a stopped search without a consumer or after Gateway interruption fails', async () => {
    const { resetSurfaceExecutorState } = await import('../src/core/surfaces/SurfaceActionExecutor');
    const { chatStreamingStore } = await import('../src/core/gateway/GatewayStores');
    resetSurfaceExecutorState();
    installDesktop(async (channel, payload) => channel === SURFACE_IPC_CHANNELS.ACTION
      ? executeSurfaceAction(payload as SurfaceActionDispatch)
      : { ok: true });
    islandViewStore.set('searching');
    islandViewPayloadStore.set({});
    chatStreamingStore.set(true);
    chatSessionIdStore.set(null);
    setRendererGatewayClient(null);

    const missingConsumer = await dispatchSurfaceAction('island', 'stop-search');

    expect(missingConsumer).toEqual({
      ok: false,
      id: 'surface-island',
      error: 'surface.search_context_required',
    });
    expect(islandViewStore.get()).toBe('searching');
    expect(chatStreamingStore.get()).toBe(true);

    const interruptSession = vi.fn(async () => {
      throw new Error('Gateway interruption rejected');
    });
    setRendererGatewayClient({ interruptSession } as unknown as GatewayClient);
    chatSessionIdStore.set('session-search');
    const interruptionFailed = await dispatchSurfaceAction('island', 'stop-search');

    expect(interruptionFailed).toEqual({
      ok: false,
      id: 'surface-island',
      error: 'surface.search_stop_failed',
    });
    expect(interruptSession).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session-search' });
    expect(islandViewStore.get()).toBe('searching');
    expect(chatStreamingStore.get()).toBe(true);
  });

  it('rejects upload cancellation without an active transfer and mail dismissal without a stable ID', async () => {
    const { resetSurfaceExecutorState } = await import('../src/core/surfaces/SurfaceActionExecutor');
    const { mailReadIdsStore } = await import('../src/core/surfaces/FloatingSurfaceBus');
    resetSurfaceExecutorState();
    installDesktop(async (channel, payload) => channel === SURFACE_IPC_CHANNELS.ACTION
      ? executeSurfaceAction(payload as SurfaceActionDispatch)
      : { ok: true });
    islandViewStore.set('uploading');
    islandViewPayloadStore.set({});

    const inactiveUpload = await dispatchSurfaceAction('island', 'cancel-upload');

    expect(inactiveUpload).toEqual({
      ok: false,
      id: 'surface-island',
      error: 'surface.upload_not_active',
    });
    expect(islandViewStore.get()).toBe('uploading');

    mailReadIdsStore.set([]);
    islandViewStore.set('mail');
    islandViewPayloadStore.set({ title: 'A title is not an identifier' });
    const unidentifiedMail = await dispatchSurfaceAction('island', 'mark-mail-read');

    expect(unidentifiedMail).toEqual({
      ok: false,
      id: 'surface-island',
      error: 'surface.mail_id_required',
    });
    expect(islandViewStore.get()).toBe('mail');
    expect(mailReadIdsStore.get()).toEqual([]);
  });

  it('covers domain effects, rejections, and recovery across all remaining DockViewTypes', async () => {
    const {
      ALL_DOCK_VIEWS,
      mailReadIdsStore,
      surfaceActionErrorDetailStore,
    } = await import('../src/core/surfaces/FloatingSurfaceBus');
    const {
      registerActiveSearchController,
      resetSurfaceExecutorState,
      runTrackedSurfaceUpload,
    } = await import('../src/core/surfaces/SurfaceActionExecutor');
    const {
      setStatusStackGroups,
      statusStackGroupsStore,
    } = await import('../src/core/shell/LayoutBus');
    const { settingsTabStore } = await import('../src/core/settings/SettingsBus');
    const { chatStreamingStore, resetGatewayBoundStoresForProfileSwitch: resetGw } = await import('../src/core/gateway/GatewayStores');

    expect(ALL_DOCK_VIEWS).toHaveLength(18);
    resetSurfaceExecutorState();
    resetGw();
    mailReadIdsStore.set([]);

    const externalCalls: string[] = [];
    const explorerCalls: string[] = [];
    installDesktop(async (channel, payload) => {
      if (channel === SURFACE_IPC_CHANNELS.ACTION) {
        return executeSurfaceAction(payload as SurfaceActionDispatch);
      }
      if (channel === IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL) {
        const url = (payload as { url: string }).url;
        externalCalls.push(url);
        return url.startsWith('https://') ? { ok: true } : { ok: false, error: 'invalid_url' };
      }
      if (channel === IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER) {
        const p = (payload as { path: string }).path;
        explorerCalls.push(p);
        return p.length > 0;
      }
      return { ok: true };
    });

    const interruptSession = vi.fn(async () => {});
    const sendMessage = vi.fn(async () => ({ ok: true, sessionId: 'sess-all' }));
    setRendererGatewayClient({
      interruptSession,
      sendMessage,
    } as unknown as GatewayClient);
    chatSessionIdStore.set('sess-all');

    // overview / empty / greeting / confused -> transition to expanded prompt
    for (const [viewName, actionName] of [
      ['overview', 'action-overview'],
      ['empty', 'action-empty'],
      ['greeting', 'action-greeting'],
      ['confused', 'action-confused'],
    ] as const) {
      islandModeStore.set('compact');
      islandViewStore.set(viewName);
      const res = await dispatchSurfaceAction('island', actionName);
      expect(res.ok).toBe(true);
      expect(islandModeStore.get()).toBe('expanded');
      expect(islandViewStore.get()).toBe('prompt');
    }

    // question (serverRequestId clarify) & choose (active session message fallback)
    const clarifyPromise = registerSurfaceServerRequest('req-q1', 'clarify');
    islandViewStore.set('question');
    islandViewPayloadStore.set({ serverRequestId: 'req-q1' });
    const qRes = await dispatchSurfaceAction('island', 'answer-question', { text: 'Use PostgreSQL' });
    expect(qRes.ok).toBe(true);
    await expect(clarifyPromise).resolves.toEqual({ answer: 'Use PostgreSQL' });

    islandViewStore.set('choose');
    const cRes = await dispatchSurfaceAction('island', 'choose-option', { option: 'Option B' });
    expect(cRes.ok).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'sess-all', message: 'Option B' }),
    );

    // uploading (AbortController cancellation)
    const abortObserved = vi.fn();
    let resolvePendingUpload!: (ok: boolean) => void;
    const uploadPromise = runTrackedSurfaceUpload('surface-island', (signal, reportProgress) => {
      reportProgress(35);
      signal.addEventListener('abort', abortObserved);
      return new Promise<boolean>((resolve) => {
        resolvePendingUpload = resolve;
      });
    });
    expect(islandViewStore.get()).toBe('uploading');
    expect(islandViewPayloadStore.get().progressPct).toBe(35);
    const cancelRes = await dispatchSurfaceAction('island', 'cancel-upload');
    expect(cancelRes.ok).toBe(true);
    expect(abortObserved).toHaveBeenCalledTimes(1);
    expect(islandViewStore.get()).toBe('upload');
    resolvePendingUpload(false);
    await expect(uploadPromise).resolves.toMatchObject({ ok: false, error: 'surface.upload_canceled' });

    // searching (stop-search aborts controller & interrupts gateway session)
    const searchAbort = new AbortController();
    const unregisterSearch = registerActiveSearchController(searchAbort);
    chatStreamingStore.set(true);
    islandViewStore.set('searching');
    const searchRes = await dispatchSurfaceAction('island', 'stop-search', { sessionId: 'sess-all' });
    expect(searchRes.ok).toBe(true);
    expect(searchAbort.signal.aborted).toBe(true);
    expect(interruptSession).toHaveBeenCalledWith({ sessionId: 'sess-all' });
    expect(chatStreamingStore.get()).toBe(false);
    expect(islandViewStore.get()).toBe('overview');
    unregisterSearch();

    // mail (mark-mail-read persists read ID & dismisses notification stack item)
    setStatusStackGroups([
      {
        kind: 'todos',
        label: 'Mail',
        items: [{ id: 'mail-42', kind: 'todos', title: 'Build passed' }],
      },
    ]);
    islandViewStore.set('mail');
    islandViewPayloadStore.set({ title: 'Build passed', itemId: 'mail-42' });
    const mailRes = await dispatchSurfaceAction('island', 'mark-mail-read');
    expect(mailRes.ok).toBe(true);
    expect(mailReadIdsStore.get()).toContain('mail-42');
    expect(statusStackGroupsStore.get().find((g) => g.kind === 'todos')?.items ?? []).toHaveLength(0);

    // result (open-result validates & preserves error view on invalid url)
    islandViewStore.set('result');
    const badResult = await dispatchSurfaceAction('island', 'open-result', { resultUrl: 'javascript:alert(1)' });
    expect(badResult).toEqual({ ok: false, id: 'surface-island', error: 'surface.result_url_invalid' });
    expect(surfaceActionErrorDetailStore.get()).toBe('surface.result_url_invalid');
    expect(islandViewStore.get()).toBe('result');

    const goodResult = await dispatchSurfaceAction('island', 'open-result', { resultUrl: 'https://docs.zavorth.ai' });
    expect(goodResult.ok).toBe(true);
    expect(externalCalls).toContain('https://docs.zavorth.ai');
    expect(islandViewStore.get()).toBe('overview');

    // note / settings / plan / finished / error+retry
    islandViewStore.set('note');
    const noteRes = await dispatchSurfaceAction('island', 'action-note', { path: 'C:\\repo' });
    expect(noteRes.ok).toBe(true);
    expect(explorerCalls).toContain('C:\\repo');

    islandViewStore.set('settings');
    const settingsRes = await dispatchSurfaceAction('island', 'action-settings', { tab: 'gateway' });
    expect(settingsRes.ok).toBe(true);
    expect(settingsTabStore.get()).toBe('gateway');

    islandViewStore.set('plan');
    const reviseRes = await dispatchSurfaceAction('island', 'revise-plan');
    expect(reviseRes.ok).toBe(true);
    expect(islandViewStore.get()).toBe('prompt');

    const planApprovePromise = registerSurfaceServerRequest('req-plan-1', 'approval');
    islandViewStore.set('plan');
    islandViewPayloadStore.set({ serverRequestId: 'req-plan-1' });
    const approvePlanRes = await dispatchSurfaceAction('island', 'approve-plan');
    expect(approvePlanRes.ok).toBe(true);
    await expect(planApprovePromise).resolves.toMatchObject({ choice: 'allow' });

    islandViewStore.set('finished');
    const finRes = await dispatchSurfaceAction('island', 'action-finished', { sessionId: 'sess-done' });
    expect(finRes.ok).toBe(true);
    expect(chatSessionIdStore.get()).toBe('sess-done');

    // error replay via retry
    sendMessage.mockResolvedValueOnce({ ok: false, sessionId: 'sess-all' });
    islandViewStore.set('prompt');
    const failedPrompt = await dispatchSurfaceAction('island', 'submit-prompt', { text: 'Retry me' });
    expect(failedPrompt.ok).toBe(false);
    islandViewStore.set('error');
    const retryRes = await dispatchSurfaceAction('island', 'retry');
    expect(retryRes.ok).toBe(true);
    expect(islandViewStore.get()).toBe('overview');
  });
});
