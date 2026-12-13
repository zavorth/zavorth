// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApprovalServerRequestParams, GatewayClient } from '@zavorth/gateway-client-core';
import {
  IPC_CHANNELS,
  type SystemNotificationActivatedPayload,
  type SystemNotificationRequest,
} from '../src/core/contracts/IpcContracts';
import {
  notifyApprovalRequired,
  notifyTurnCompleted,
} from '../src/core/notifications/NativeNotificationsBus';
import {
  handleNativeNotificationActivation,
  startNativeNotificationActivationHandling,
} from '../src/core/notifications/NativeNotificationActivation';
import { handleApprovalServerRequest } from '../src/core/gateway/GatewayInit';
import {
  chatSessionIdStore,
  setupChatEventHandlers,
} from '../src/core/gateway/GatewayStores';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import { localeStore } from '../src/core/i18n/LocaleBus';
import { setActiveProfileId, writeScopedSetting } from '../src/core/settings/ScopedSettingsStore';
import {
  islandViewPayloadStore,
  islandViewStore,
  surfaceActionErrorStore,
} from '../src/core/surfaces/FloatingSurfaceBus';

const originalDesktop = window.zavorthDesktop;
const listeners = new Map<string, (...args: unknown[]) => void>();
const cleanups: Array<() => void> = [];
let ipcInvoke: ReturnType<typeof vi.fn>;

function approvalRequest(
  requestId: string,
  sessionId = 'session-b',
): ApprovalServerRequestParams {
  return {
    requestId,
    approval: {
      id: `approval-${requestId}`,
      sessionId,
      kind: 'command',
      title: 'Run tests',
      description: 'Allow the test command',
      riskLevel: 'medium',
      requestedBy: { type: 'agent', id: 'agent-1' },
      scopeOptions: ['once', 'session'],
      defaultScope: 'once',
    },
  } as unknown as ApprovalServerRequestParams;
}

function activationPayload(
  request: SystemNotificationRequest,
  actionId?: 'approve' | 'deny',
): SystemNotificationActivatedPayload {
  return {
    id: request.id,
    kind: request.kind,
    title: request.title,
    body: request.body,
    sessionId: request.sessionId,
    ...(request.serverRequestId ? { serverRequestId: request.serverRequestId } : {}),
    ...(request.approvalId ? { approvalId: request.approvalId } : {}),
    ...(request.defaultScope ? { defaultScope: request.defaultScope } : {}),
    ...(request.detail ? { detail: request.detail } : {}),
    ...(actionId ? { actionId } : {}),
  };
}

beforeEach(() => {
  localStorage.clear();
  setActiveProfileId('default');
  localeStore.set('en');
  listeners.clear();
  chatSessionIdStore.set('session-a');
  islandViewStore.set('overview');
  islandViewPayloadStore.set({});
  surfaceActionErrorStore.set(null);
  vi.spyOn(document, 'hasFocus').mockReturnValue(false);
  ipcInvoke = vi.fn(async (_channel: string, payload: SystemNotificationRequest) => ({
    status: 'shown',
    id: payload.id,
  }));
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke,
    ipcSend: async () => {},
    ipcOn: (channel: string, listener: (...args: unknown[]) => void) => {
      listeners.set(channel, listener);
      return () => listeners.delete(channel);
    },
    ipcOff: (channel: string) => listeners.delete(channel),
  };
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  setRendererGatewayClient(null);
  chatSessionIdStore.set(null);
  window.zavorthDesktop = originalDesktop;
  vi.restoreAllMocks();
});

describe('Native notification preferences, events, and activation', () => {
  it('notifies only a successful active assistant turn while away and deduplicates its row ID', async () => {
    const event = {
      sessionId: 'session-a',
      rowId: 'turn-direct-success',
      text: 'Completed answer',
      role: 'assistant' as const,
      outcome: 'success' as const,
    };

    await expect(notifyTurnCompleted(event, 'session-a')).resolves.toEqual({
      status: 'shown',
      id: 'turn-complete:session-a:turn-direct-success',
    });
    await expect(notifyTurnCompleted(event, 'session-a')).resolves.toEqual({
      status: 'suppressed',
      reason: 'duplicate',
    });
    expect(ipcInvoke).toHaveBeenCalledOnce();
    expect(ipcInvoke.mock.calls[0]?.[0]).toBe(IPC_CHANNELS.SYSTEM_NOTIFICATION_SHOW);
    expect(ipcInvoke.mock.calls[0]?.[1]).toMatchObject({
      kind: 'turn-complete',
      title: 'Turn completed',
      body: 'Completed answer',
      sessionId: 'session-a',
    });
  });

  it('suppresses focused, inactive, non-success, non-assistant, and disabled turn events', async () => {
    vi.mocked(document.hasFocus).mockReturnValue(true);
    const base = {
      sessionId: 'session-a',
      text: 'Answer',
      role: 'assistant' as const,
      outcome: 'success' as const,
    };
    await expect(notifyTurnCompleted({ ...base, rowId: 'turn-focused' }, 'session-a'))
      .resolves.toEqual({ status: 'suppressed', reason: 'foreground' });

    vi.mocked(document.hasFocus).mockReturnValue(false);
    await expect(notifyTurnCompleted({ ...base, rowId: 'turn-inactive' }, 'session-other'))
      .resolves.toEqual({ status: 'suppressed', reason: 'inactive_session' });
    await expect(notifyTurnCompleted({ ...base, rowId: 'turn-error', outcome: 'error' }, 'session-a'))
      .resolves.toEqual({ status: 'suppressed', reason: 'invalid_event' });
    await expect(notifyTurnCompleted({ ...base, rowId: 'turn-user', role: 'user' }, 'session-a'))
      .resolves.toEqual({ status: 'suppressed', reason: 'invalid_event' });

    writeScopedSetting('notifications.turn_complete', false, { scope: 'global' });
    await expect(notifyTurnCompleted({ ...base, rowId: 'turn-disabled' }, 'session-a'))
      .resolves.toEqual({ status: 'suppressed', reason: 'preference_disabled' });
    expect(ipcInvoke).not.toHaveBeenCalled();
  });

  it('consumes message.complete through the real Gateway handler and suppresses a replay', async () => {
    const gatewayListeners = new Map<string, Set<(payload: unknown) => void>>();
    const client = {
      state: 'connected',
      on: (name: string, listener: (payload: unknown) => void) => {
        const entries = gatewayListeners.get(name) ?? new Set();
        entries.add(listener);
        gatewayListeners.set(name, entries);
        return () => entries.delete(listener);
      },
      subscribeSession: async () => ({}),
    } as unknown as GatewayClient;
    setRendererGatewayClient(client);
    cleanups.push(setupChatEventHandlers());
    const emit = (payload: unknown): void => {
      for (const listener of gatewayListeners.get('message.complete') ?? []) listener(payload);
    };
    const event = {
      sessionId: 'session-a',
      rowId: 'turn-gateway-replay',
      text: 'Gateway answer',
      role: 'assistant',
      outcome: 'success',
    };

    emit(event);
    await vi.waitFor(() => expect(ipcInvoke).toHaveBeenCalledOnce());
    emit(event);
    await Promise.resolve();
    expect(ipcInvoke).toHaveBeenCalledOnce();
  });

  it('uses independent approval preferences and notifies an off-screen approval even while focused', async () => {
    vi.mocked(document.hasFocus).mockReturnValue(true);
    await expect(notifyApprovalRequired(approvalRequest('approval-focused-active'), 'session-b'))
      .resolves.toEqual({ status: 'suppressed', reason: 'foreground' });

    await expect(notifyApprovalRequired(approvalRequest('approval-focused-other'), 'session-a'))
      .resolves.toMatchObject({ status: 'shown' });
    expect(ipcInvoke.mock.calls[0]?.[1]).toMatchObject({
      kind: 'approval-required',
      sessionId: 'session-b',
      actions: [{ id: 'approve', text: 'Approve' }, { id: 'deny', text: 'Deny' }],
    });

    writeScopedSetting('notifications.approval_required', false, { scope: 'global' });
    vi.mocked(document.hasFocus).mockReturnValue(false);
    await expect(notifyApprovalRequired(approvalRequest('approval-disabled'), 'session-a'))
      .resolves.toEqual({ status: 'suppressed', reason: 'preference_disabled' });
    expect(ipcInvoke).toHaveBeenCalledOnce();
  });

  it('resolves an approval action once through the registered server request and focuses its session', async () => {
    vi.mocked(document.hasFocus).mockReturnValue(true);
    cleanups.push(startNativeNotificationActivationHandling());
    const pending = handleApprovalServerRequest(approvalRequest('approval-action-flow'));
    await vi.waitFor(() => expect(ipcInvoke).toHaveBeenCalledOnce());
    const request = ipcInvoke.mock.calls[0]?.[1] as SystemNotificationRequest;

    listeners.get(IPC_CHANNELS.SYSTEM_NOTIFICATION_ACTIVATED)?.(activationPayload(request, 'approve'));

    await expect(pending).resolves.toEqual({ choice: 'allow', decision: 'allow', scope: 'once' });
    expect(chatSessionIdStore.get()).toBe('session-b');
    expect(islandViewStore.get()).toBe('overview');
    expect(islandViewPayloadStore.get()).toEqual({});
    expect(handleNativeNotificationActivation(activationPayload(request, 'approve'))).toBe(false);
    expect(surfaceActionErrorStore.get()).toBe('surface.action_failed');

    expect(handleNativeNotificationActivation(activationPayload({
      id: 'turn-click-flow',
      kind: 'turn-complete',
      title: 'Turn completed',
      body: 'Answer',
      sessionId: 'session-c',
    }))).toBe(true);
    expect(chatSessionIdStore.get()).toBe('session-c');
  });

  it('does not report native failure as success and allows an authoritative retry', async () => {
    ipcInvoke.mockResolvedValueOnce({ status: 'unsupported', error: 'notifications.unsupported' });
    const event = {
      sessionId: 'session-a',
      rowId: 'turn-native-retry',
      text: 'Answer',
      role: 'assistant' as const,
      outcome: 'success' as const,
    };
    await expect(notifyTurnCompleted(event, 'session-a')).resolves.toEqual({
      status: 'unsupported',
      error: 'notifications.unsupported',
    });

    ipcInvoke.mockResolvedValueOnce({ status: 'shown', id: 'turn-complete:session-a:turn-native-retry' });
    await expect(notifyTurnCompleted(event, 'session-a')).resolves.toEqual({
      status: 'shown',
      id: 'turn-complete:session-a:turn-native-retry',
    });
    expect(ipcInvoke).toHaveBeenCalledTimes(2);
  });
});
