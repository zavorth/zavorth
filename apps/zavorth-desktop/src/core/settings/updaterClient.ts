/**
 * The renderer side of the update check.
 *
 * The result is normalized at the boundary: a missing bridge or an unexpected
 * payload becomes an explicit unavailable/error state, never a silent success.
 */

import { APP_LIFECYCLE_IPC_CHANNELS } from '../../../electron/bridge/AppLifecycleIpc.js';

export type DesktopUpdateStatus = 'up-to-date' | 'available' | 'unavailable' | 'error';

export interface DesktopUpdateResult {
  readonly status: DesktopUpdateStatus;
  readonly version?: string;
  readonly message?: string;
  readonly url?: string;
}

const VALID_STATUSES: ReadonlySet<string> = new Set([
  'up-to-date',
  'available',
  'unavailable',
  'error',
]);

function normalizeResult(payload: unknown): DesktopUpdateResult {
  if (!payload || typeof payload !== 'object') {
    return { status: 'error', message: 'The update service returned an unreadable answer.' };
  }

  const record = payload as Record<string, unknown>;
  if (typeof record.status !== 'string' || !VALID_STATUSES.has(record.status)) {
    return { status: 'error', message: 'The update service returned an unrecognized state.' };
  }

  return {
    status: record.status as DesktopUpdateStatus,
    ...(typeof record.version === 'string' ? { version: record.version } : {}),
    ...(typeof record.message === 'string' ? { message: record.message } : {}),
    ...(typeof record.url === 'string' ? { url: record.url } : {}),
  };
}

export async function checkForUpdates(): Promise<DesktopUpdateResult> {
  const api = window.zavorthDesktop;
  if (!api?.ipcInvoke) {
    return {
      status: 'unavailable',
      message: 'Update checks are only available in the desktop app.',
    };
  }

  try {
    const payload = await api.ipcInvoke(APP_LIFECYCLE_IPC_CHANNELS.UPDATES_CHECK);
    return normalizeResult(payload);
  } catch (error: unknown) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'The update check failed.',
    };
  }
}
