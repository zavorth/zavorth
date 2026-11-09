import { describe, expect, it, vi } from 'vitest';
import {
  registerCompanionIpc,
  COMPANION_IPC_CHANNELS,
  type IpcMainLike,
} from './companion-ipc';
import type { CompanionWindowController } from './companion-window';

function createMockIpcMain() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const listeners = new Map<string, Array<(event: unknown, ...args: unknown[]) => void>>();

  const ipc: IpcMainLike = {
    handle: vi.fn((channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => {
      handlers.set(channel, listener);
    }),
    on: vi.fn((channel: string, listener: (event: unknown, ...args: unknown[]) => void) => {
      const list = listeners.get(channel) ?? [];
      list.push(listener);
      listeners.set(channel, list);
    }),
    removeHandler: vi.fn((channel: string) => {
      handlers.delete(channel);
    }),
    removeAllListeners: vi.fn((channel: string) => {
      listeners.delete(channel);
    }),
  };

  return {
    ipc,
    handlers,
    listeners,
    triggerHandle: async (channel: string, payload?: unknown) => {
      const handler = handlers.get(channel);
      if (!handler) throw new Error(`No handler registered for ${channel}`);
      return handler({}, payload);
    },
    triggerEvent: (channel: string, payload?: unknown) => {
      const list = listeners.get(channel) ?? [];
      for (const listener of list) {
        listener({}, payload);
      }
    },
  };
}

function createMockController() {
  return {
    showNearCursor: vi.fn(),
    showAtCoordinates: vi.fn(),
    hide: vi.fn(),
    toggle: vi.fn(),
    setSize: vi.fn(),
    getBounds: vi.fn(() => ({ x: 200, y: 150, width: 680, height: 84 })),
    isVisible: vi.fn(() => true),
    destroy: vi.fn(),
    getWindow: vi.fn(),
    sendEvent: vi.fn(),
  } as unknown as CompanionWindowController;
}

describe('companion-ipc', () => {
  it('registers all required IPC channels', () => {
    const { ipc } = createMockIpcMain();
    const controller = createMockController();

    registerCompanionIpc({
      ipc,
      getWindowController: () => controller,
    });

    expect(ipc.handle).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.summon, expect.any(Function));
    expect(ipc.handle).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.dismiss, expect.any(Function));
    expect(ipc.handle).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.getState, expect.any(Function));
    expect(ipc.handle).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.dispatchPrompt, expect.any(Function));
    expect(ipc.handle).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.captureScreen, expect.any(Function));
    expect(ipc.on).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.toggle, expect.any(Function));
    expect(ipc.on).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.resize, expect.any(Function));
  });

  it('handles summon IPC call and triggers showNearCursor and onSummon', async () => {
    const mockIpc = createMockIpcMain();
    const controller = createMockController();
    const onSummon = vi.fn().mockResolvedValue(undefined);

    registerCompanionIpc({
      ipc: mockIpc.ipc,
      getWindowController: () => controller,
      onSummon,
    });

    const response = (await mockIpc.triggerHandle(COMPANION_IPC_CHANNELS.summon, {
      mode: 'voice',
    })) as { ok: boolean };

    expect(response.ok).toBe(true);
    expect(controller.showNearCursor).toHaveBeenCalled();
    expect(onSummon).toHaveBeenCalledWith('voice');
  });

  it('handles dismiss IPC call and triggers hide and onDismiss', async () => {
    const mockIpc = createMockIpcMain();
    const controller = createMockController();
    const onDismiss = vi.fn().mockResolvedValue(undefined);

    registerCompanionIpc({
      ipc: mockIpc.ipc,
      getWindowController: () => controller,
      onDismiss,
    });

    const response = (await mockIpc.triggerHandle(COMPANION_IPC_CHANNELS.dismiss)) as {
      ok: boolean;
    };

    expect(response.ok).toBe(true);
    expect(controller.hide).toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalled();
  });

  it('handles toggle IPC message', () => {
    const mockIpc = createMockIpcMain();
    const controller = createMockController();

    registerCompanionIpc({
      ipc: mockIpc.ipc,
      getWindowController: () => controller,
    });

    mockIpc.triggerEvent(COMPANION_IPC_CHANNELS.toggle);

    expect(controller.toggle).toHaveBeenCalled();
  });

  it('handles resize IPC message and filters invalid dimensions', () => {
    const mockIpc = createMockIpcMain();
    const controller = createMockController();

    registerCompanionIpc({
      ipc: mockIpc.ipc,
      getWindowController: () => controller,
    });

    // Invalid dimension
    mockIpc.triggerEvent(COMPANION_IPC_CHANNELS.resize, { width: -10, height: 100 });
    expect(controller.setSize).not.toHaveBeenCalled();

    // Valid dimension
    mockIpc.triggerEvent(COMPANION_IPC_CHANNELS.resize, { width: 680, height: 520 });
    expect(controller.setSize).toHaveBeenCalledWith({ width: 680, height: 520 });
  });

  it('handles getState IPC call', async () => {
    const mockIpc = createMockIpcMain();
    const controller = createMockController();

    registerCompanionIpc({
      ipc: mockIpc.ipc,
      getWindowController: () => controller,
    });

    const state = (await mockIpc.triggerHandle(COMPANION_IPC_CHANNELS.getState)) as {
      visible: boolean;
      bounds: { x: number; y: number; width: number; height: number } | null;
    };

    expect(state.visible).toBe(true);
    expect(state.bounds).toEqual({ x: 200, y: 150, width: 680, height: 84 });
  });

  it('handles dispatchPrompt IPC call and forwards prompt text', async () => {
    const mockIpc = createMockIpcMain();
    const controller = createMockController();
    const onDispatchPrompt = vi.fn().mockResolvedValue({ turnId: 'turn-123' });

    registerCompanionIpc({
      ipc: mockIpc.ipc,
      getWindowController: () => controller,
      onDispatchPrompt,
    });

    const response = (await mockIpc.triggerHandle(COMPANION_IPC_CHANNELS.dispatchPrompt, {
      prompt: 'Hello Zavorth',
      attachmentIds: ['att-1'],
    })) as { ok: boolean; data: { turnId: string } };

    expect(response.ok).toBe(true);
    expect(response.data).toEqual({ turnId: 'turn-123' });
    expect(onDispatchPrompt).toHaveBeenCalledWith('Hello Zavorth', ['att-1']);
  });

  it('handles captureScreen IPC call and returns capture data', async () => {
    const mockIpc = createMockIpcMain();
    const controller = createMockController();
    const onCaptureScreen = vi.fn().mockResolvedValue({
      thumbnailDataUrl: 'data:image/png;base64,mock',
      byteSize: 1024,
    });

    registerCompanionIpc({
      ipc: mockIpc.ipc,
      getWindowController: () => controller,
      onCaptureScreen,
    });

    const response = (await mockIpc.triggerHandle(COMPANION_IPC_CHANNELS.captureScreen)) as {
      ok: boolean;
      data: { thumbnailDataUrl: string; byteSize: number };
    };

    expect(response.ok).toBe(true);
    expect(response.data.thumbnailDataUrl).toBe('data:image/png;base64,mock');
    expect(onCaptureScreen).toHaveBeenCalled();
  });

  it('unregisters all channels when disposal function is called', () => {
    const mockIpc = createMockIpcMain();
    const controller = createMockController();

    const unregister = registerCompanionIpc({
      ipc: mockIpc.ipc,
      getWindowController: () => controller,
    });

    unregister();

    expect(mockIpc.ipc.removeHandler).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.summon);
    expect(mockIpc.ipc.removeHandler).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.dismiss);
    expect(mockIpc.ipc.removeHandler).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.getState);
    expect(mockIpc.ipc.removeHandler).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.dispatchPrompt);
    expect(mockIpc.ipc.removeHandler).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.captureScreen);
    expect(mockIpc.ipc.removeAllListeners).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.toggle);
    expect(mockIpc.ipc.removeAllListeners).toHaveBeenCalledWith(COMPANION_IPC_CHANNELS.resize);
  });
});
