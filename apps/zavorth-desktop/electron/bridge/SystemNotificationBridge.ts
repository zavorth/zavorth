import { ipcMain, Notification, type BrowserWindow } from 'electron';
import { createNotificationRegistry } from './NotificationRegistry.js';
import {
  IPC_CHANNELS,
  type SystemNotificationAction,
  type SystemNotificationActionId,
  type SystemNotificationActivatedPayload,
  type SystemNotificationRequest,
  type SystemNotificationResult,
} from '../../src/core/contracts/IpcContracts.js';

const APPROVAL_SCOPES = new Set(['once', 'session', 'duration', 'always']);
const ACTION_IDS = new Set<SystemNotificationActionId>(['approve', 'deny']);

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validActions(value: unknown): value is readonly SystemNotificationAction[] | undefined {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length > 2) return false;
  const ids = new Set<SystemNotificationActionId>();
  for (const action of value) {
    if (!action || typeof action !== 'object') return false;
    const candidate = action as Partial<SystemNotificationAction>;
    if (!candidate.id || !ACTION_IDS.has(candidate.id) || ids.has(candidate.id)) return false;
    if (!nonEmptyString(candidate.text)) return false;
    ids.add(candidate.id);
  }
  return true;
}

function validRequest(value: unknown): value is SystemNotificationRequest {
  if (!value || typeof value !== 'object') return false;
  const request = value as Partial<SystemNotificationRequest>;
  if (!nonEmptyString(request.id) || !nonEmptyString(request.title)) return false;
  if (typeof request.body !== 'string' || !nonEmptyString(request.sessionId)) return false;
  if (request.kind !== 'turn-complete' && request.kind !== 'approval-required') return false;
  if (!validActions(request.actions)) return false;
  if (request.kind === 'turn-complete') return request.actions === undefined || request.actions.length === 0;
  return nonEmptyString(request.serverRequestId)
    && nonEmptyString(request.approvalId)
    && typeof request.defaultScope === 'string'
    && APPROVAL_SCOPES.has(request.defaultScope)
    && nonEmptyString(request.detail);
}

function activationPayload(
  request: SystemNotificationRequest,
  actionId?: SystemNotificationActionId,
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

/** Registers native operating-system notifications and their activation round trip. */
export function registerSystemNotificationBridge(mainWindow: BrowserWindow): () => void {
  // Retained until click/action/failed or the TTL — a Windows banner-timeout
  // `close` must not release an object Action Center still presents.
  const registry = createNotificationRegistry();

  const handleShow = (
    _event: Electron.IpcMainInvokeEvent,
    request: SystemNotificationRequest,
  ): SystemNotificationResult => {
    if (!validRequest(request)) {
      return { status: 'failed', error: 'notifications.invalid_request' };
    }
    if (!Notification.isSupported()) {
      return { status: 'unsupported', error: 'notifications.unsupported' };
    }

    try {
      const actions = request.actions ?? [];
      const notification = new Notification({
        title: request.title,
        body: request.body,
        actions: actions.map((action) => ({ type: 'button', text: action.text })),
      });
      const activate = (actionId?: SystemNotificationActionId): void => {
        if (mainWindow.isDestroyed()) return;
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send(
          IPC_CHANNELS.SYSTEM_NOTIFICATION_ACTIVATED,
          activationPayload(request, actionId),
        );
      };

      notification.on('click', () => activate());
      notification.on('action', (event: unknown, legacyIndex?: number) => {
        const details = event as { readonly actionIndex?: unknown };
        const actionIndex = typeof legacyIndex === 'number'
          ? legacyIndex
          : typeof details?.actionIndex === 'number'
            ? details.actionIndex
            : -1;
        const action = actions[actionIndex];
        if (action) activate(action.id);
      });
      notification.show();
      registry.retain(notification);
      return { status: 'shown', id: request.id };
    } catch {
      return { status: 'failed', error: 'notifications.show_failed' };
    }
  };

  ipcMain.handle(IPC_CHANNELS.SYSTEM_NOTIFICATION_SHOW, handleShow);

  return () => {
    ipcMain.removeHandler(IPC_CHANNELS.SYSTEM_NOTIFICATION_SHOW);
    registry.closeAll();
  };
}
