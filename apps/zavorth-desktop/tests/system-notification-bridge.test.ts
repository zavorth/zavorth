import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import {
  IPC_CHANNELS,
  type SystemNotificationActivatedPayload,
  type SystemNotificationRequest,
} from '../src/core/contracts/IpcContracts';

const native = vi.hoisted(() => {
  class FakeNotification {
    static supported = true;
    static showError: Error | null = null;
    static readonly instances: FakeNotification[] = [];
    readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();
    readonly show = vi.fn(() => {
      if (FakeNotification.showError) throw FakeNotification.showError;
    });
    readonly close = vi.fn(() => this.emit('close'));

    constructor(readonly options: Record<string, unknown>) {
      FakeNotification.instances.push(this);
    }

    static isSupported(): boolean {
      return FakeNotification.supported;
    }

    on(event: string, listener: (...args: unknown[]) => void): this {
      const listeners = this.listeners.get(event) ?? [];
      listeners.push(listener);
      this.listeners.set(event, listeners);
      return this;
    }

    removeListener(event: string, listener: (...args: unknown[]) => void): this {
      const listeners = this.listeners.get(event) ?? [];
      this.listeners.set(event, listeners.filter((candidate) => candidate !== listener));
      return this;
    }

    emit(event: string, ...args: unknown[]): void {
      for (const listener of this.listeners.get(event) ?? []) listener(...args);
    }
  }

  return {
    handlers: new Map<string, (event: IpcMainInvokeEvent, payload?: unknown) => unknown>(),
    FakeNotification,
  };
});

vi.mock('electron', () => ({
  Notification: native.FakeNotification,
  ipcMain: {
    handle: (channel: string, handler: (event: IpcMainInvokeEvent, payload?: unknown) => unknown) => {
      native.handlers.set(channel, handler);
    },
    removeHandler: (channel: string) => native.handlers.delete(channel),
  },
}));

import { registerSystemNotificationBridge } from '../electron/bridge/SystemNotificationBridge';

const mainWindow = {
  isDestroyed: () => false,
  show: vi.fn(),
  focus: vi.fn(),
  webContents: { send: vi.fn() },
} as unknown as BrowserWindow;
let cleanup: (() => void) | null = null;

function turnRequest(id = 'turn-native-1'): SystemNotificationRequest {
  return {
    id,
    kind: 'turn-complete',
    title: 'Turn completed',
    body: 'The answer is ready',
    sessionId: 'session-a',
  };
}

function approvalRequest(id = 'approval-native-1'): SystemNotificationRequest {
  return {
    id,
    kind: 'approval-required',
    title: 'Approval required',
    body: 'Run the test suite',
    sessionId: 'session-b',
    serverRequestId: 'server-request-1',
    approvalId: 'approval-1',
    defaultScope: 'once',
    detail: 'Run the test suite',
    actions: [
      { id: 'approve', text: 'Approve' },
      { id: 'deny', text: 'Deny' },
    ],
  };
}

async function invoke<T>(payload: unknown): Promise<T> {
  const handler = native.handlers.get(IPC_CHANNELS.SYSTEM_NOTIFICATION_SHOW);
  if (!handler) throw new Error('Missing native notification handler');
  return await handler({} as IpcMainInvokeEvent, payload) as T;
}

beforeEach(() => {
  native.handlers.clear();
  native.FakeNotification.instances.length = 0;
  native.FakeNotification.supported = true;
  native.FakeNotification.showError = null;
  vi.mocked(mainWindow.show).mockClear();
  vi.mocked(mainWindow.focus).mockClear();
  vi.mocked(mainWindow.webContents.send).mockClear();
  cleanup = registerSystemNotificationBridge(mainWindow);
});

afterEach(() => {
  cleanup?.();
  cleanup = null;
  native.handlers.clear();
  vi.restoreAllMocks();
});

describe('Native operating-system notifications', () => {
  it('shows a turn notification and round-trips a body click with focus and session context', async () => {
    await expect(invoke(turnRequest())).resolves.toEqual({ status: 'shown', id: 'turn-native-1' });
    const notification = native.FakeNotification.instances[0];
    expect(notification?.options).toEqual({
      title: 'Turn completed',
      body: 'The answer is ready',
      actions: [],
    });
    expect(notification?.show).toHaveBeenCalledOnce();

    notification?.emit('click');

    expect(mainWindow.show).toHaveBeenCalledOnce();
    expect(mainWindow.focus).toHaveBeenCalledOnce();
    expect(mainWindow.webContents.send).toHaveBeenCalledExactlyOnceWith(
      IPC_CHANNELS.SYSTEM_NOTIFICATION_ACTIVATED,
      turnRequest(),
    );
  });

  it('maps an approval action button to its stable action ID and complete request context', async () => {
    await expect(invoke(approvalRequest())).resolves.toEqual({ status: 'shown', id: 'approval-native-1' });
    const notification = native.FakeNotification.instances[0];
    expect(notification?.options).toMatchObject({
      actions: [{ type: 'button', text: 'Approve' }, { type: 'button', text: 'Deny' }],
    });

    notification?.emit('action', { actionIndex: 1 });

    const expected: SystemNotificationActivatedPayload = {
      id: 'approval-native-1',
      kind: 'approval-required',
      title: 'Approval required',
      body: 'Run the test suite',
      sessionId: 'session-b',
      serverRequestId: 'server-request-1',
      approvalId: 'approval-1',
      defaultScope: 'once',
      detail: 'Run the test suite',
      actionId: 'deny',
    };
    expect(mainWindow.webContents.send).toHaveBeenCalledExactlyOnceWith(
      IPC_CHANNELS.SYSTEM_NOTIFICATION_ACTIVATED,
      expected,
    );
  });

  it('reports unsupported and malformed requests without constructing a native notification', async () => {
    native.FakeNotification.supported = false;
    await expect(invoke(turnRequest('unsupported-turn'))).resolves.toEqual({
      status: 'unsupported',
      error: 'notifications.unsupported',
    });
    await expect(invoke({ ...turnRequest('invalid-turn'), title: '' })).resolves.toEqual({
      status: 'failed',
      error: 'notifications.invalid_request',
    });
    await expect(invoke({ ...approvalRequest('invalid-approval'), approvalId: '' })).resolves.toEqual({
      status: 'failed',
      error: 'notifications.invalid_request',
    });
    expect(native.FakeNotification.instances).toHaveLength(0);
  });

  it('structures show failures and closes live notifications during cleanup', async () => {
    await expect(invoke(turnRequest('live-turn'))).resolves.toEqual({ status: 'shown', id: 'live-turn' });
    const live = native.FakeNotification.instances[0];
    if (!live) throw new Error('Expected a live notification');
    native.FakeNotification.showError = new Error('OS notification service failed');
    await expect(invoke(turnRequest('failed-turn'))).resolves.toEqual({
      status: 'failed',
      error: 'notifications.show_failed',
    });

    cleanup?.();
    cleanup = null;
    expect(live.close).toHaveBeenCalledOnce();
    expect(native.handlers.has(IPC_CHANNELS.SYSTEM_NOTIFICATION_SHOW)).toBe(false);
  });
});
