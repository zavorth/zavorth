import { ipcMain } from 'electron';
import type { ScreenDimension } from './companion-position.js';
import type { CompanionWindowController } from './companion-window.js';

export interface IpcMainLike {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): void;
  removeHandler(channel: string): void;
  removeAllListeners(channel: string): void;
}

export const COMPANION_IPC_CHANNELS = {
  summon: 'zavorth:companion:summon',
  dismiss: 'zavorth:companion:dismiss',
  toggle: 'zavorth:companion:toggle',
  resize: 'zavorth:companion:resize',
  getState: 'zavorth:companion:get-state',
  dispatchPrompt: 'zavorth:companion:dispatch-prompt',
  captureScreen: 'zavorth:companion:capture-screen',
  event: 'zavorth:companion:event',
} as const;

export interface CompanionIpcDeps {
  readonly ipc?: IpcMainLike;
  readonly getWindowController: () => CompanionWindowController;
  readonly onSummon?: (mode: 'voice' | 'text') => Promise<void> | void;
  readonly onDismiss?: () => Promise<void> | void;
  readonly onDispatchPrompt?: (prompt: string, attachmentIds?: string[]) => Promise<unknown> | unknown;
  readonly onCaptureScreen?: () => Promise<unknown> | unknown;
  readonly log?: (message: string) => void;
}

export interface CompanionWindowStateResult {
  readonly visible: boolean;
  readonly bounds: { x: number; y: number; width: number; height: number } | null;
}

export function registerCompanionIpc(deps: CompanionIpcDeps): () => void {
  const ipc = deps.ipc ?? (ipcMain as unknown as IpcMainLike);

  registerSummonHandler(ipc, deps);
  registerDismissHandler(ipc, deps);
  registerToggleHandler(ipc, deps);
  registerResizeHandler(ipc, deps);
  registerGetStateHandler(ipc, deps);
  registerDispatchPromptHandler(ipc, deps);
  registerCaptureScreenHandler(ipc, deps);

  return () => unregisterCompanionIpc(ipc);
}

function registerSummonHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.summon, async (_event, payload?: unknown) => {
    try {
      const record = payload && typeof payload === 'object' ? (payload as { mode?: unknown }) : {};
      const mode = record.mode === 'voice' ? 'voice' : 'text';
      deps.getWindowController().showNearCursor();
      if (deps.onSummon) {
        await deps.onSummon(mode);
      }
      return { ok: true };
    } catch (error) {
      deps.log?.(`Failed to summon companion: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function registerDismissHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.dismiss, async () => {
    try {
      deps.getWindowController().hide();
      if (deps.onDismiss) {
        await deps.onDismiss();
      }
      return { ok: true };
    } catch (error) {
      deps.log?.(`Failed to dismiss companion: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function registerToggleHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.on(COMPANION_IPC_CHANNELS.toggle, () => {
    deps.getWindowController().toggle();
  });
}

function registerResizeHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.on(COMPANION_IPC_CHANNELS.resize, (_event, dim: unknown) => {
    if (isValidDimension(dim)) {
      deps.getWindowController().setSize(dim);
    }
  });
}

function registerGetStateHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.getState, (): CompanionWindowStateResult => {
    const controller = deps.getWindowController();
    return {
      visible: controller.isVisible(),
      bounds: controller.getBounds(),
    };
  });
}

function registerDispatchPromptHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.dispatchPrompt, async (_event, payload?: unknown) => {
    const record =
      payload && typeof payload === 'object'
        ? (payload as { prompt?: unknown; attachmentIds?: unknown })
        : {};
    const prompt = String(record.prompt || '').trim();
    const attachmentIds = Array.isArray(record.attachmentIds)
      ? record.attachmentIds.filter((item): item is string => typeof item === 'string')
      : [];

    if (!deps.onDispatchPrompt) {
      return { ok: false, error: 'No prompt dispatcher registered' };
    }

    try {
      const result = await deps.onDispatchPrompt(prompt, attachmentIds);
      return { ok: true, data: result };
    } catch (error) {
      deps.log?.(`Prompt dispatch failed: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function registerCaptureScreenHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.captureScreen, async () => {
    if (!deps.onCaptureScreen) {
      return { ok: false, error: 'No screen capture handler registered' };
    }
    try {
      const result = await deps.onCaptureScreen();
      return { ok: true, data: result };
    } catch (error) {
      deps.log?.(`Screen capture IPC failed: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function isValidDimension(dim: unknown): dim is ScreenDimension {
  if (!dim || typeof dim !== 'object') return false;
  const candidate = dim as { width?: unknown; height?: unknown };
  return (
    typeof candidate.width === 'number' &&
    Number.isFinite(candidate.width) &&
    candidate.width > 0 &&
    typeof candidate.height === 'number' &&
    Number.isFinite(candidate.height) &&
    candidate.height > 0
  );
}

function unregisterCompanionIpc(ipc: IpcMainLike): void {
  ipc.removeHandler(COMPANION_IPC_CHANNELS.summon);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.dismiss);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.getState);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.dispatchPrompt);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.captureScreen);
  ipc.removeAllListeners(COMPANION_IPC_CHANNELS.toggle);
  ipc.removeAllListeners(COMPANION_IPC_CHANNELS.resize);
}
