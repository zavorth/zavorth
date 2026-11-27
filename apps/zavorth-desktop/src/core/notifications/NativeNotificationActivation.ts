import { desktopBridge } from '../bridge/DesktopBridge';
import { openChatSession } from '../gateway/GatewayStores';
import {
  islandModeStore,
  islandViewPayloadStore,
  islandViewStore,
  surfaceActionErrorStore,
} from '../surfaces/FloatingSurfaceBus';
import { resolveSurfaceServerRequest } from '../surfaces/SurfaceServerRequests';
import {
  IPC_CHANNELS,
  type SystemNotificationActivatedPayload,
} from '../../../electron/bridge/IpcContracts.js';

const APPROVAL_SCOPES = new Set(['once', 'session', 'duration', 'always']);
let activeCleanup: (() => void) | null = null;

function validPayload(value: unknown): value is SystemNotificationActivatedPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as Partial<SystemNotificationActivatedPayload>;
  if (typeof payload.id !== 'string' || !payload.id.trim()) return false;
  if (typeof payload.sessionId !== 'string' || !payload.sessionId.trim()) return false;
  if (payload.kind !== 'turn-complete' && payload.kind !== 'approval-required') return false;
  if (payload.actionId !== undefined && payload.actionId !== 'approve' && payload.actionId !== 'deny') return false;
  if (payload.kind === 'turn-complete') return true;
  return typeof payload.serverRequestId === 'string'
    && payload.serverRequestId.trim().length > 0
    && typeof payload.approvalId === 'string'
    && payload.approvalId.trim().length > 0
    && typeof payload.defaultScope === 'string'
    && APPROVAL_SCOPES.has(payload.defaultScope);
}

export function handleNativeNotificationActivation(value: unknown): boolean {
  if (!validPayload(value)) return false;
  openChatSession(value.sessionId);

  if (value.kind === 'turn-complete') return true;

  islandModeStore.set('expanded');
  islandViewPayloadStore.set({
    approvalId: value.approvalId,
    serverRequestId: value.serverRequestId,
    sessionId: value.sessionId,
    title: value.title,
    detail: value.detail ?? value.body,
  });
  islandViewStore.set('approval');

  if (!value.actionId || !value.serverRequestId || !value.defaultScope) return true;

  const resolved = resolveSurfaceServerRequest(value.serverRequestId, 'approval', {
    choice: value.actionId === 'approve' ? 'allow' : 'deny',
    decision: value.actionId === 'approve' ? 'allow' : 'deny',
    scope: value.defaultScope,
  });
  if (!resolved) {
    surfaceActionErrorStore.set('surface.action_failed');
    return false;
  }

  surfaceActionErrorStore.set(null);
  islandViewStore.set('overview');
  islandViewPayloadStore.set({});
  return true;
}

export function startNativeNotificationActivationHandling(): () => void {
  activeCleanup?.();
  if (!desktopBridge.isElectron) {
    activeCleanup = null;
    return () => {};
  }

  const unsubscribe = desktopBridge.onIpc<unknown>(
    IPC_CHANNELS.SYSTEM_NOTIFICATION_ACTIVATED,
    (payload) => {
      handleNativeNotificationActivation(payload);
    },
  );
  const cleanup = (): void => {
    unsubscribe();
    if (activeCleanup === cleanup) activeCleanup = null;
  };
  activeCleanup = cleanup;
  return cleanup;
}
