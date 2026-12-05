import { randomUUID } from 'node:crypto';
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
  dispatchResult: 'zavorth:companion:dispatch-result',
  cancel: 'zavorth:companion:cancel',
  captureScreen: 'zavorth:companion:capture-screen',
  readCapture: 'zavorth:companion:read-capture',
  getSettings: 'zavorth:companion:get-settings',
  updateSettings: 'zavorth:companion:update-settings',
  setVoiceMuted: 'zavorth:companion:set-voice-muted',
  voiceMuted: 'zavorth:companion:voice-muted',
  openInZavorth: 'zavorth:companion:open-in-zavorth',
  context: 'zavorth:companion:context',
  event: 'zavorth:companion:event',
  action: 'zavorth:companion:action',
  pushEvent: 'zavorth:companion:push-event',
} as const;

export interface CompanionAttachmentTransfer {
  readonly id: string;
  readonly name: string;
  readonly thumbnailDataUrl?: string;
  readonly byteSize?: number;
  readonly mimeType?: string;
  readonly dataUrl?: string;
  readonly captureId?: string;
  readonly kind?: 'image' | 'audio' | 'video' | 'file';
  readonly durationMs?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface CompanionDispatchResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface CompanionCaptureDescriptor {
  readonly captureId: string;
  readonly thumbnailDataUrl?: string;
  readonly byteSize?: number;
  readonly width?: number;
  readonly height?: number;
}

export type CompanionSenderScope = 'app' | 'main';

export interface CompanionIpcDeps {
  readonly ipc?: IpcMainLike;
  readonly getWindowController: () => CompanionWindowController;
  /**
   * Every channel is denied unless the sender is one of the Zavorth windows
   * allowed for that scope. `app` accepts the main window and the Companion
   * window; `main` accepts only the main window.
   */
  readonly isTrustedSender: (event: unknown, scope: CompanionSenderScope) => boolean;
  readonly onSummon?: (mode: 'voice' | 'text') => Promise<void> | void;
  readonly onDismiss?: () => Promise<void> | void;
  /**
   * Sends a message to the main window. The main window owns the conversation
   * and the gateway client, so the Companion never dispatches directly.
   */
  readonly sendToMain?: (channel: string, payload: unknown) => boolean;
  /** Legacy synchronous dispatcher, kept for tests and simple hosts. */
  readonly onDispatchPrompt?: (
    prompt: string,
    attachmentIds?: string[],
    attachments?: readonly CompanionAttachmentTransfer[],
  ) => Promise<unknown> | unknown;
  readonly onCaptureScreen?: () => Promise<unknown> | unknown;
  readonly isCaptureEnabled?: () => boolean;
  readonly onGetSettings?: () => Promise<unknown> | unknown;
  readonly onUpdateSettings?: (patch: unknown) => Promise<unknown> | unknown;
  readonly onSetVoiceMuted?: (muted: boolean) => Promise<unknown> | unknown;
  readonly onCancel?: () => Promise<unknown> | unknown;
  readonly onOpenInZavorth?: () => Promise<unknown> | unknown;
  readonly log?: (message: string) => void;
}

interface PendingDispatch {
  readonly resolve: (result: CompanionDispatchResult) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

interface StagedCapture {
  readonly dataUrl: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly width?: number;
  readonly height?: number;
  readonly createdAt: number;
}

interface CompanionIpcState {
  readonly pendingDispatches: Map<string, PendingDispatch>;
  readonly captures: Map<string, StagedCapture>;
}

const DISPATCH_TIMEOUT_MS = 5 * 60_000;
const CAPTURE_TTL_MS = 5 * 60_000;
const MAX_STAGED_CAPTURES = 6;
const UNTRUSTED_SENDER_ERROR = 'companion.untrustedSender';

function acceptsSender(
  deps: CompanionIpcDeps,
  event: unknown,
  scope: CompanionSenderScope,
): boolean {
  try {
    return deps.isTrustedSender(event, scope);
  } catch (error) {
    deps.log?.(`Companion sender validation failed: ${String(error)}`);
    return false;
  }
}

export interface CompanionWindowStateResult {
  readonly visible: boolean;
  readonly bounds: { x: number; y: number; width: number; height: number } | null;
}

export function registerCompanionIpc(deps: CompanionIpcDeps): () => void {
  const ipc = deps.ipc ?? (ipcMain as unknown as IpcMainLike);
  const state: CompanionIpcState = {
    pendingDispatches: new Map(),
    captures: new Map(),
  };

  registerSummonHandler(ipc, deps);
  registerDismissHandler(ipc, deps);
  registerToggleHandler(ipc, deps);
  registerResizeHandler(ipc, deps);
  registerGetStateHandler(ipc, deps);
  registerDispatchPromptHandler(ipc, deps, state);
  registerDispatchResultHandler(ipc, deps, state);
  registerCancelHandler(ipc, deps);
  registerCaptureScreenHandler(ipc, deps, state);
  registerReadCaptureHandler(ipc, deps, state);
  registerSettingsHandlers(ipc, deps);
  registerVoiceMutedHandler(ipc, deps);
  registerOpenInZavorthHandler(ipc, deps);
  registerPushEventHandler(ipc, deps);

  return () => unregisterCompanionIpc(ipc, state);
}

function registerSummonHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.summon, async (event, payload?: unknown) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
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
  ipc.handle(COMPANION_IPC_CHANNELS.dismiss, async (event) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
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
  ipc.on(COMPANION_IPC_CHANNELS.toggle, (event) => {
    if (!acceptsSender(deps, event, 'app')) return;
    deps.getWindowController().toggle();
  });
}

function registerResizeHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.on(COMPANION_IPC_CHANNELS.resize, (event, dim: unknown) => {
    if (!acceptsSender(deps, event, 'app')) return;
    if (isValidDimension(dim)) {
      deps.getWindowController().setSize(dim);
    }
  });
}

function registerGetStateHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.getState, (event): CompanionWindowStateResult => {
    if (!acceptsSender(deps, event, 'app')) {
      return { visible: false, bounds: null };
    }
    const controller = deps.getWindowController();
    return {
      visible: controller.isVisible(),
      bounds: controller.getBounds(),
    };
  });
}

interface ParsedDispatchPayload {
  readonly prompt: string;
  readonly attachmentIds: string[];
  readonly attachments: CompanionAttachmentTransfer[];
}

function parseDispatchPayload(payload: unknown): ParsedDispatchPayload {
  const record =
    payload && typeof payload === 'object'
      ? (payload as { prompt?: unknown; attachmentIds?: unknown; attachments?: unknown })
      : {};
  const prompt = String(record.prompt || '').trim();
  const attachmentIds = Array.isArray(record.attachmentIds)
    ? record.attachmentIds.filter((item): item is string => typeof item === 'string')
    : [];
  const attachments = Array.isArray(record.attachments)
    ? record.attachments.filter(
        (item): item is CompanionAttachmentTransfer =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as CompanionAttachmentTransfer).id === 'string' &&
          typeof (item as CompanionAttachmentTransfer).name === 'string',
      )
    : [];
  return { prompt, attachmentIds, attachments };
}

function registerDispatchPromptHandler(
  ipc: IpcMainLike,
  deps: CompanionIpcDeps,
  state: CompanionIpcState,
): void {
  ipc.handle(COMPANION_IPC_CHANNELS.dispatchPrompt, async (event, payload?: unknown) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
    const { prompt, attachmentIds, attachments } = parseDispatchPayload(payload);
    if (!prompt && attachments.length === 0) {
      return { ok: false, error: 'companion.empty' };
    }
    if (prompt.length > 64_000) {
      return { ok: false, error: 'companion.promptTooLarge' };
    }

    if (deps.sendToMain) {
      const requestId = randomUUID();
      const resultPromise = new Promise<CompanionDispatchResult>((resolve) => {
        const timer = setTimeout(() => {
          state.pendingDispatches.delete(requestId);
          resolve({ ok: false, error: 'companion.dispatchTimeout' });
        }, DISPATCH_TIMEOUT_MS);
        state.pendingDispatches.set(requestId, { resolve, timer });
      });
      const sent = deps.sendToMain(COMPANION_IPC_CHANNELS.action, {
        requestId,
        prompt,
        attachmentIds,
        attachments,
      });
      if (!sent) {
        const pending = state.pendingDispatches.get(requestId);
        if (pending) {
          clearTimeout(pending.timer);
          state.pendingDispatches.delete(requestId);
        }
        return { ok: false, error: 'companion.mainUnavailable' };
      }
      return resultPromise;
    }

    if (!deps.onDispatchPrompt) {
      return { ok: false, error: 'companion.noDispatcher' };
    }

    try {
      const result = await deps.onDispatchPrompt(prompt, attachmentIds, attachments);
      const record =
        result && typeof result === 'object'
          ? (result as { ok?: unknown; error?: unknown })
          : null;
      return {
        ok: record?.ok !== false,
        ...(typeof record?.error === 'string' ? { error: record.error } : {}),
      };
    } catch (error) {
      deps.log?.(`Prompt dispatch failed: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function registerDispatchResultHandler(
  ipc: IpcMainLike,
  deps: CompanionIpcDeps,
  state: CompanionIpcState,
): void {
  ipc.on(COMPANION_IPC_CHANNELS.dispatchResult, (event, payload: unknown) => {
    if (!acceptsSender(deps, event, 'main')) return;
    const record =
      payload && typeof payload === 'object'
        ? (payload as { requestId?: unknown; result?: unknown })
        : {};
    const requestId = typeof record.requestId === 'string' ? record.requestId : '';
    const pending = state.pendingDispatches.get(requestId);
    if (!pending) return;

    clearTimeout(pending.timer);
    state.pendingDispatches.delete(requestId);
    const raw =
      record.result && typeof record.result === 'object'
        ? (record.result as { ok?: unknown; error?: unknown })
        : {};
    pending.resolve({
      ok: raw.ok === true,
      ...(typeof raw.error === 'string' ? { error: raw.error } : {}),
    });
  });
}

function registerCancelHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.cancel, async (event) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
    try {
      if (deps.sendToMain?.(COMPANION_IPC_CHANNELS.cancel, {})) {
        return { ok: true };
      }
      if (deps.onCancel) {
        await deps.onCancel();
        return { ok: true };
      }
      return { ok: false, error: 'companion.mainUnavailable' };
    } catch (error) {
      deps.log?.(`Companion cancel failed: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function registerCaptureScreenHandler(
  ipc: IpcMainLike,
  deps: CompanionIpcDeps,
  state: CompanionIpcState,
): void {
  ipc.handle(COMPANION_IPC_CHANNELS.captureScreen, async (event) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
    if (deps.isCaptureEnabled && !deps.isCaptureEnabled()) {
      return { ok: false, error: 'capture.disabled' };
    }
    if (!deps.onCaptureScreen) {
      return { ok: false, error: 'capture.no_handler' };
    }
    try {
      const result = await deps.onCaptureScreen();
      return { ok: true, data: stageCapture(state, result) };
    } catch (error) {
      deps.log?.(`Screen capture IPC failed: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function registerReadCaptureHandler(
  ipc: IpcMainLike,
  deps: CompanionIpcDeps,
  state: CompanionIpcState,
): void {
  ipc.handle(COMPANION_IPC_CHANNELS.readCapture, async (event, payload?: unknown) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
    const captureId =
      payload && typeof payload === 'object' && typeof (payload as { captureId?: unknown }).captureId === 'string'
        ? (payload as { captureId: string }).captureId
        : '';
    const capture = state.captures.get(captureId);
    if (!capture || Date.now() - capture.createdAt > CAPTURE_TTL_MS) {
      state.captures.delete(captureId);
      return { ok: false, error: 'capture.expired' };
    }
    return {
      ok: true,
      data: {
        dataUrl: capture.dataUrl,
        mimeType: capture.mimeType,
        byteSize: capture.byteSize,
        ...(capture.width !== undefined ? { width: capture.width } : {}),
        ...(capture.height !== undefined ? { height: capture.height } : {}),
      },
    };
  });
}

function stageCapture(state: CompanionIpcState, raw: unknown): CompanionCaptureDescriptor {
  const record =
    raw && typeof raw === 'object'
      ? (raw as {
          buffer?: unknown;
          dataUrl?: unknown;
          thumbnailDataUrl?: unknown;
          byteSize?: unknown;
          width?: unknown;
          height?: unknown;
        })
      : {};
  const buffer = toNodeBuffer(record.buffer);
  const thumbnailDataUrl =
    typeof record.thumbnailDataUrl === 'string' ? record.thumbnailDataUrl : undefined;
  const rawDataUrl =
    typeof record.dataUrl === 'string' && record.dataUrl.startsWith('data:')
      ? record.dataUrl
      : buffer
        ? `data:image/png;base64,${buffer.toString('base64')}`
        : thumbnailDataUrl;
  if (!rawDataUrl) {
    throw new Error('capture.no_source');
  }

  const mimeType = rawDataUrl.startsWith('data:')
    ? rawDataUrl.slice(5, rawDataUrl.indexOf(';')) || 'image/png'
    : 'image/png';
  const byteSize =
    buffer?.byteLength ??
    (typeof record.byteSize === 'number'
      ? record.byteSize
      : Math.round((rawDataUrl.length - rawDataUrl.indexOf(',') - 1) * 0.75));
  const captureId = randomUUID();

  pruneCaptures(state);
  state.captures.set(captureId, {
    dataUrl: rawDataUrl,
    mimeType,
    byteSize,
    ...(typeof record.width === 'number' ? { width: record.width } : {}),
    ...(typeof record.height === 'number' ? { height: record.height } : {}),
    createdAt: Date.now(),
  });

  return {
    captureId,
    ...(thumbnailDataUrl ? { thumbnailDataUrl } : {}),
    byteSize,
    ...(typeof record.width === 'number' ? { width: record.width } : {}),
    ...(typeof record.height === 'number' ? { height: record.height } : {}),
  };
}

function toNodeBuffer(value: unknown): Buffer | null {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  return null;
}

function pruneCaptures(state: CompanionIpcState): void {
  const now = Date.now();
  for (const [captureId, capture] of state.captures) {
    if (now - capture.createdAt > CAPTURE_TTL_MS) {
      state.captures.delete(captureId);
    }
  }
  while (state.captures.size >= MAX_STAGED_CAPTURES) {
    const oldest = state.captures.keys().next().value;
    if (oldest === undefined) break;
    state.captures.delete(oldest);
  }
}

function registerSettingsHandlers(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.getSettings, async (event) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
    if (!deps.onGetSettings) {
      return { enabled: true, shortcut: 'Alt+Space' };
    }
    return deps.onGetSettings();
  });

  ipc.handle(COMPANION_IPC_CHANNELS.updateSettings, async (event, patch?: unknown) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
    if (!deps.onUpdateSettings) {
      return { ok: false, error: 'No settings handler registered' };
    }
    try {
      return await deps.onUpdateSettings(patch);
    } catch (error) {
      deps.log?.(`Companion settings update failed: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function registerVoiceMutedHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.setVoiceMuted, async (event, payload?: unknown) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
    const muted =
      Boolean(payload) &&
      typeof payload === 'object' &&
      (payload as { muted?: unknown }).muted === true;
    try {
      const result = deps.onSetVoiceMuted
        ? await deps.onSetVoiceMuted(muted)
        : { ok: false, error: 'companion.noMuteHandler' };
      const record =
        result && typeof result === 'object' ? (result as { ok?: unknown }) : {};
      if (record.ok !== false) {
        deps.getWindowController().sendEvent(COMPANION_IPC_CHANNELS.voiceMuted, { muted });
        deps.sendToMain?.(COMPANION_IPC_CHANNELS.voiceMuted, { muted });
      }
      return result;
    } catch (error) {
      deps.log?.(`Companion voice mute failed: ${String(error)}`);
      return { ok: false, error: (error as Error).message };
    }
  });
}

function registerOpenInZavorthHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.handle(COMPANION_IPC_CHANNELS.openInZavorth, async (event) => {
    if (!acceptsSender(deps, event, 'app')) {
      return { ok: false, error: UNTRUSTED_SENDER_ERROR };
    }
    deps.getWindowController().hide();
    if (deps.onOpenInZavorth) {
      await deps.onOpenInZavorth();
    }
    return { ok: true };
  });
}

function registerPushEventHandler(ipc: IpcMainLike, deps: CompanionIpcDeps): void {
  ipc.on(COMPANION_IPC_CHANNELS.pushEvent, (event, payload: unknown) => {
    if (!acceptsSender(deps, event, 'main')) return;
    deps.getWindowController().sendEvent(COMPANION_IPC_CHANNELS.event, payload);
    // The in-app fallback card lives in the main window and listens on the
    // same channel name through its preload bridge.
    deps.sendToMain?.(COMPANION_IPC_CHANNELS.event, payload);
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

function unregisterCompanionIpc(ipc: IpcMainLike, state: CompanionIpcState): void {
  for (const pending of state.pendingDispatches.values()) {
    clearTimeout(pending.timer);
  }
  state.pendingDispatches.clear();
  state.captures.clear();

  ipc.removeHandler(COMPANION_IPC_CHANNELS.summon);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.dismiss);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.getState);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.dispatchPrompt);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.cancel);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.captureScreen);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.readCapture);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.getSettings);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.updateSettings);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.setVoiceMuted);
  ipc.removeHandler(COMPANION_IPC_CHANNELS.openInZavorth);
  ipc.removeAllListeners(COMPANION_IPC_CHANNELS.toggle);
  ipc.removeAllListeners(COMPANION_IPC_CHANNELS.resize);
  ipc.removeAllListeners(COMPANION_IPC_CHANNELS.dispatchResult);
  ipc.removeAllListeners(COMPANION_IPC_CHANNELS.pushEvent);
}
