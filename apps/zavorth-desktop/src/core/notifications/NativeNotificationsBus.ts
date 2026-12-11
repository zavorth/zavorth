import type { ApprovalServerRequestParams } from '@zavorth/gateway-client-core';
import { createTranslator, getLoadedLocaleDictionary } from '@zavorth/ui';
import { desktopBridge } from '../bridge/DesktopBridge';
import { localeStore } from '../i18n/LocaleBus';
import { desktopPreferencesStore } from '../settings/DesktopPreferencesBus';
import { readScopedSetting } from '../settings/ScopedSettingsStore';
import {
  isFloatingSurfaceActive,
  islandModeStore,
  islandMoodStore,
  islandSurfaceStateStore,
  islandViewPayloadStore,
  islandViewStore,
  showFloatingSurface,
} from '../surfaces/FloatingSurfaceBus';
import {
  IPC_CHANNELS,
  type SystemNotificationRequest,
  type SystemNotificationResult,
} from '../../../electron/bridge/IpcContracts.js';
import { rendererLogger } from '../logging/rendererLogger.js';

const MAX_REMEMBERED_NOTIFICATIONS = 512;
const rememberedNotificationIds = new Set<string>();

export type ProactiveRemotePushListener = (request: SystemNotificationRequest) => void | Promise<void>;
const proactiveRemotePushListeners = new Set<ProactiveRemotePushListener>();

export function registerProactiveRemotePushListener(
  listener: ProactiveRemotePushListener,
): () => void {
  proactiveRemotePushListeners.add(listener);
  return () => {
    proactiveRemotePushListeners.delete(listener);
  };
}

function fanOutProactiveRemotePush(request: SystemNotificationRequest): void {
  if (proactiveRemotePushListeners.size === 0) return;
  for (const listener of proactiveRemotePushListeners) {
    try {
      void Promise.resolve(listener(request)).catch((err) => {
        rendererLogger.warn('[NativeNotifications] Proactive remote push listener failed:', err);
      });
    } catch (err) {
      rendererLogger.warn('[NativeNotifications] Proactive remote push listener threw:', err);
    }
  }
}

export interface TurnCompletionNotificationEvent {
  readonly sessionId: string;
  readonly rowId: string;
  readonly text: string;
  readonly role?: 'user' | 'assistant' | 'system';
  readonly outcome: 'success' | 'error' | 'interrupted' | 'stopped';
}

export type NotificationSuppressionReason =
  | 'invalid_event'
  | 'preference_disabled'
  | 'foreground'
  | 'inactive_session'
  | 'duplicate';

export type DesktopNotificationResult =
  | SystemNotificationResult
  | { readonly status: 'suppressed'; readonly reason: NotificationSuppressionReason }
  | {
      readonly status: 'unsupported' | 'failed';
      readonly error: 'notifications.host_unavailable' | 'notifications.ipc_failed' | 'notifications.invalid_response';
    };

function preferenceEnabled(key: string): boolean {
  if (!desktopPreferencesStore.get().backgroundNotifications) {
    return false;
  }
  const value = readScopedSetting<unknown>(key, true, { scope: 'global' });
  return typeof value === 'boolean' ? value : true;
}

function isDynamicIslandRoutingEnabled(): boolean {
  return islandSurfaceStateStore.get() !== 'hidden' || isFloatingSurfaceActive('island');
}

function isBackgrounded(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.hidden) return true;
  return typeof document.hasFocus === 'function' && !document.hasFocus();
}

function translator() {
  const locale = localeStore.get();
  return createTranslator(locale, getLoadedLocaleDictionary(locale));
}

function claimNotification(id: string): boolean {
  if (rememberedNotificationIds.has(id)) return false;
  rememberedNotificationIds.add(id);
  if (rememberedNotificationIds.size > MAX_REMEMBERED_NOTIFICATIONS) {
    const oldest = rememberedNotificationIds.values().next().value;
    if (typeof oldest === 'string') rememberedNotificationIds.delete(oldest);
  }
  return true;
}

function parseNativeResult(value: unknown): SystemNotificationResult | null {
  if (!value || typeof value !== 'object') return null;
  const result = value as Partial<SystemNotificationResult>;
  if (result.status === 'shown') {
    return typeof result.id === 'string' && result.id ? { status: 'shown', id: result.id } : null;
  }
  if (result.status === 'unsupported' && result.error === 'notifications.unsupported') {
    return { status: 'unsupported', error: result.error };
  }
  if (result.status === 'failed' && (
    result.error === 'notifications.invalid_request'
    || result.error === 'notifications.show_failed'
  )) {
    return { status: 'failed', error: result.error };
  }
  return null;
}

async function showNotification(
  request: SystemNotificationRequest,
): Promise<DesktopNotificationResult> {
  if (!claimNotification(request.id)) return { status: 'suppressed', reason: 'duplicate' };

  fanOutProactiveRemotePush(request);

  if (isDynamicIslandRoutingEnabled()) {
    const isApproval = request.kind === 'approval-required';
    islandModeStore.set('expanded');
    islandMoodStore.set(isApproval ? 'working' : 'idle');
    islandViewStore.set(isApproval ? 'approval' : 'overview');
    islandViewPayloadStore.set({
      ...islandViewPayloadStore.get(),
      sessionId: request.sessionId,
      title: request.title,
      detail: request.body,
      ...(request.approvalId ? { approvalId: request.approvalId } : {}),
      ...(request.serverRequestId ? { serverRequestId: request.serverRequestId } : {}),
    });
    showFloatingSurface('island', {
      source: 'notification',
      kind: request.kind,
      sessionId: request.sessionId,
    });
    return { status: 'shown', id: request.id };
  }

  if (!desktopBridge.isElectron) {
    rememberedNotificationIds.delete(request.id);
    return { status: 'unsupported', error: 'notifications.host_unavailable' };
  }

  let rawResult: unknown;
  try {
    rawResult = await desktopBridge.sendIpc<SystemNotificationResult, SystemNotificationRequest>(
      IPC_CHANNELS.SYSTEM_NOTIFICATION_SHOW,
      request,
    );
  } catch {
    rememberedNotificationIds.delete(request.id);
    return { status: 'failed', error: 'notifications.ipc_failed' };
  }

  const result = parseNativeResult(rawResult);
  if (!result) {
    rememberedNotificationIds.delete(request.id);
    return { status: 'failed', error: 'notifications.invalid_response' };
  }
  if (result.status !== 'shown') rememberedNotificationIds.delete(request.id);
  if (result.status !== 'shown') rendererLogger.warn('[NativeNotifications] Notification was not shown:', result.error);
  return result;
}

export async function notifyTurnCompleted(
  event: TurnCompletionNotificationEvent,
  activeSessionId: string,
): Promise<DesktopNotificationResult> {
  if (!event.sessionId.trim() || !event.rowId.trim()) {
    return { status: 'suppressed', reason: 'invalid_event' };
  }
  if ((event.role ?? 'assistant') !== 'assistant' || event.outcome !== 'success') {
    return { status: 'suppressed', reason: 'invalid_event' };
  }
  if (!preferenceEnabled('notifications.turn_complete')) {
    return { status: 'suppressed', reason: 'preference_disabled' };
  }
  if (!isBackgrounded()) return { status: 'suppressed', reason: 'foreground' };
  if (event.sessionId !== activeSessionId) return { status: 'suppressed', reason: 'inactive_session' };

  const t = translator();
  return showNotification({
    id: `turn-complete:${event.sessionId}:${event.rowId}`,
    kind: 'turn-complete',
    title: t('toast.info.turnCompleted'),
    body: event.text.trim().slice(0, 140),
    sessionId: event.sessionId,
  });
}

export async function notifyApprovalRequired(
  request: ApprovalServerRequestParams,
  activeSessionId: string,
): Promise<DesktopNotificationResult> {
  const serverRequestId = String(request.requestId).trim();
  const approval = request.approval;
  if (!serverRequestId || !approval?.id.trim() || !approval.sessionId.trim()) {
    return { status: 'suppressed', reason: 'invalid_event' };
  }
  if (!preferenceEnabled('notifications.approval_required')) {
    return { status: 'suppressed', reason: 'preference_disabled' };
  }
  if (!isBackgrounded() && approval.sessionId === activeSessionId) {
    return { status: 'suppressed', reason: 'foreground' };
  }

  const t = translator();
  return showNotification({
    id: `approval-required:${serverRequestId}`,
    kind: 'approval-required',
    title: t('approval.title'),
    body: approval.description.trim() || approval.title,
    sessionId: approval.sessionId,
    serverRequestId,
    approvalId: approval.id,
    defaultScope: approval.defaultScope,
    detail: approval.description,
    actions: [
      { id: 'approve', text: t('action.approve') },
      { id: 'deny', text: t('action.deny') },
    ],
  });
}
