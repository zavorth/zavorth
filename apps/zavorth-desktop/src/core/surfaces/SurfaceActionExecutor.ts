import type { CompanionAttachmentItem } from '@zavorth/ui';
import type {
  OpenExternalResult,
  ScreenCaptureResult,
  SurfaceActionDispatch,
  SurfaceOperationResult,
} from '../../../electron/bridge/IpcContracts.js';
import { IPC_CHANNELS } from '../../../electron/bridge/IpcContracts.js';
import { desktopBridge } from '../bridge/DesktopBridge';
import { activeSessionIdStore, activeWorkspaceStore, createNewSession } from '../session/SessionBus';
import { selectFilesForComposer } from '../composer/ComposerFileAttachments';
import { openSettings, parseDesktopSettingsTab } from '../settings/SettingsBus';
import { dismissStatusStackItem, statusStackGroupsStore } from '../shell/LayoutBus';
import {
  companionAttachmentsStore,
  companionCaptureErrorStore,
  companionPhaseStore,
  companionResponseStore,
  companionStreamingStore,
  companionVoiceMutedStore,
  hideFloatingSurface,
  islandModeStore,
  islandViewPayloadStore,
  islandViewStore,
  markMailItemRead,
  surfaceActionErrorDetailStore,
  surfaceActionErrorStore,
} from './FloatingSurfaceBus';
import { resolveSurfaceServerRequest } from './SurfaceServerRequests';
import { CompanionTurnController } from './CompanionTurnController';
import {
  chatSessionIdStore,
  chatStreamingStore,
  ensureChatSessionSubscription,
  openChatSession,
  resolveGatewayApproval,
} from '../gateway/GatewayStores';
import { $sessionSlices, getSessionSlice } from '../session/sessionSliceStore';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient';
import {
  sendConversationMessage,
  uploadAttachmentToGateway,
} from '../conversation/DesktopConversationService';
import type { ConversationAttachment } from '../conversation/ConversationService';
import { createDirectConversationTarget } from '../conversation/ConversationStore';
import type { ConversationTarget, SessionId } from '@zavorth/gateway-client-core';
import { rendererLogger } from '../logging/rendererLogger.js';

let lastFailedDispatch: SurfaceActionDispatch | null = null;
let activeUploadAbort: AbortController | null = null;
let activeSearchAbort: AbortController | null = null;

export function registerActiveSearchController(controller: AbortController): () => void {
  activeSearchAbort = controller;
  return () => {
    if (activeSearchAbort === controller) {
      activeSearchAbort = null;
    }
  };
}

const companionTurns = new CompanionTurnController();
let companionStreamCleanup: (() => void) | null = null;
let companionStreamGeneration = 0;
let companionCancelBarrier: Promise<void> | null = null;
let companionActiveSessionId: string | null = null;
let companionActiveDelivery: Promise<boolean> | null = null;

function finishCompanionTurn(generation: number): void {
  if (!companionTurns.isCurrent(generation)) return;
  companionTurns.finish(generation);
  stopCompanionStreamWatcher(generation);
  companionActiveSessionId = null;
}

function stopCompanionStreamWatcher(generation?: number): void {
  if (generation !== undefined && companionStreamGeneration !== generation) return;
  companionStreamGeneration = 0;
  if (companionStreamCleanup) {
    companionStreamCleanup();
    companionStreamCleanup = null;
  }
}

export async function runCompanionScreenCapture(): Promise<boolean> {
  companionCaptureErrorStore.set(null);
  if (!desktopBridge.isElectron) {
    companionCaptureErrorStore.set('companion.captureFailed');
    return false;
  }
  try {
    const result = await desktopBridge.sendIpc<ScreenCaptureResult>(IPC_CHANNELS.SYSTEM_CAPTURE_SCREEN);
    if (!result?.ok || !result.thumbnailDataUrl) {
      companionCaptureErrorStore.set('companion.captureFailed');
      return false;
    }
    const item: CompanionAttachmentItem = {
      id: `capture-${Date.now()}-${companionAttachmentsStore.get().length + 1}`,
      name: 'Screen capture',
      thumbnailDataUrl: result.thumbnailDataUrl,
      byteSize: result.byteSize,
      mimeType: 'image/png',
      dataUrl: result.thumbnailDataUrl,
      kind: 'image',
    };
    companionAttachmentsStore.set([...companionAttachmentsStore.get(), item]);
    return true;
  } catch {
    companionCaptureErrorStore.set('companion.captureFailed');
    return false;
  }
}

export interface CompanionDispatchResult {
  readonly ok: boolean;
  readonly error?: string;
}

interface ResolvedAttachmentBytes {
  readonly name: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

const MAX_COMPANION_ATTACHMENT_BYTES = 32 * 1024 * 1024;
const COMPANION_RESPONSE_TIMEOUT_MS = 300_000;
const ATTACHMENT_FALLBACK_PROMPT = 'Please analyze the attached content.';
const AUDIO_FALLBACK_PROMPT = 'Please listen to the attached audio and respond.';

function decodeDataUrl(dataUrl: string): { mimeType: string; bytes: Uint8Array } | null {
  if (!dataUrl.startsWith('data:')) return null;
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  const metadata = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  const mimeType = metadata.split(';')[0] || 'application/octet-stream';
  const isBase64 = /(?:^|;)base64(?:;|$)/.test(metadata);
  try {
    if (isBase64) {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      return { mimeType, bytes };
    }
    return {
      mimeType,
      bytes: new TextEncoder().encode(decodeURIComponent(payload)),
    };
  } catch {
    return null;
  }
}

async function resolveCompanionAttachment(
  item: CompanionAttachmentItem,
): Promise<ResolvedAttachmentBytes | null> {
  let dataUrl = item.dataUrl;
  if (!dataUrl && item.captureId) {
    try {
      const response = await desktopBridge.sendIpc<{
        ok: boolean;
        data?: { dataUrl?: string; mimeType?: string };
        error?: string;
      }>(IPC_CHANNELS.COMPANION_READ_CAPTURE, { captureId: item.captureId });
      if (response?.ok && response.data?.dataUrl) {
        dataUrl = response.data.dataUrl;
      } else if (typeof response?.error === 'string' && response.error.startsWith('capture.')) {
        // The staged screenshot expired or was pruned. Surface the real
        // reason instead of a generic upload failure.
        throw new Error(response.error);
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('capture.')) {
        throw error;
      }
      return null;
    }
  }
  if (!dataUrl && item.thumbnailDataUrl?.startsWith('data:')) {
    dataUrl = item.thumbnailDataUrl;
  }
  if (!dataUrl) return null;

  const decoded = decodeDataUrl(dataUrl);
  if (!decoded || decoded.bytes.byteLength === 0) return null;
  return {
    name: item.name,
    mimeType: item.mimeType || decoded.mimeType,
    bytes: decoded.bytes,
  };
}

async function uploadCompanionAttachments(
  items: readonly CompanionAttachmentItem[],
  target?: ConversationTarget,
  signal?: AbortSignal,
): Promise<readonly ConversationAttachment[]> {
  if (items.length === 0) return [];
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') {
    throw new Error('settings.gateway.disconnected');
  }

  const sessionId = target?.kind === 'direct' ? target.sessionId : undefined;
  const uploaded: ConversationAttachment[] = [];
  for (const item of items) {
    if (signal?.aborted) throw new Error('companion.turnCanceled');
    const resolved = await resolveCompanionAttachment(item);
    if (signal?.aborted) throw new Error('companion.turnCanceled');
    if (!resolved || resolved.bytes.byteLength > MAX_COMPANION_ATTACHMENT_BYTES) {
      throw new Error('surface.error.uploadFailed');
    }
    const receipt = await uploadAttachmentToGateway(client, {
      name: resolved.name,
      mimeType: resolved.mimeType,
      bytes: resolved.bytes,
      ...(sessionId ? { sessionId } : {}),
      ...(signal ? { signal } : {}),
    });
    uploaded.push({
      name: resolved.name,
      mimeType: resolved.mimeType,
      size: resolved.bytes.byteLength,
      uploadReceipt: receipt,
    });
  }
  return uploaded;
}

async function deliverSurfaceMessage(
  message: string,
  target?: ConversationTarget,
  attachments?: readonly ConversationAttachment[],
): Promise<boolean> {
  const result = await sendConversationMessage({
    message,
    target,
    ...(attachments && attachments.length > 0 ? { attachments } : {}),
  });
  if (result.status === 'rejected') {
    rendererLogger.error('[SurfaceActionExecutor] Gateway rejected surface message delivery.', {
      sessionId: result.conversationId,
      status: result.status,
      raw: result.raw,
    });
  }
  return result.status !== 'rejected';
}

export async function runQuickEntrySubmit(text: string, target = 'current'): Promise<boolean> {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const sessionId = target === 'new'
    ? await createNewSession()
    : target === 'current'
      ? undefined
      : target;
  const conversationTarget = sessionId
    ? createDirectConversationTarget({ id: sessionId, backend: 'gateway' })
    : undefined;
  return deliverSurfaceMessage(trimmed, conversationTarget);
}

function companionDispatchError(error: unknown): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (
      message.startsWith('settings.') ||
      message.startsWith('surface.') ||
      message.startsWith('companion.')
    ) {
      return message;
    }
    // The gateway/model rejection is the truth the user needs to see (for
    // example, a model that cannot read audio). Do not replace it with a
    // locally invented excuse.
    if (message.length > 0) {
      return message.length > 400 ? `${message.slice(0, 400)}…` : message;
    }
  }
  return 'surface.error.promptRejected';
}

export async function runCompanionSubmit(
  text: string,
  attachments: readonly CompanionAttachmentItem[] = companionAttachmentsStore.get(),
  target?: ConversationTarget,
): Promise<CompanionDispatchResult> {
  const trimmed = text.trim();
  if (!trimmed && attachments.length === 0) {
    return { ok: false, error: 'companion.empty' };
  }

  // A cancellation already in flight must land before the next turn starts;
  // the gateway interrupt is session-scoped and would otherwise hit the new turn.
  await companionCancelBarrier;

  const turn = companionTurns.begin();
  const turnGeneration = turn.generation;
  stopCompanionStreamWatcher();
  companionCaptureErrorStore.set(null);
  companionResponseStore.set('');
  companionStreamingStore.set(true);
  companionPhaseStore.set('thinking');

  const watchedSessionId =
    target?.kind === 'direct' ? target.sessionId : chatSessionIdStore.get();
  // The gateway interrupt is session-scoped; remember the session this turn
  // actually targets so a cancelled card cannot interrupt another conversation.
  companionActiveSessionId = watchedSessionId ?? null;

  let baselineAssistantIds = new Set<string>();
  let sawBusyTurn = false;
  let sawAssistantReply = false;
  let responseTimer: ReturnType<typeof setTimeout> | null = null;

  const syncFromSlice = () => {
    if (!companionTurns.isCurrent(turnGeneration)) return;
    if (!watchedSessionId) return;
    const slice = getSessionSlice(watchedSessionId);
    if (!slice) return;
    if (slice.busy) sawBusyTurn = true;

    const latestReply = slice.messages
      .slice()
      .reverse()
      .find(
        (message) =>
          message.role === 'assistant' &&
          !baselineAssistantIds.has(message.id) &&
          message.content.trim().length > 0,
      );
    if (latestReply) {
      sawAssistantReply = true;
      companionResponseStore.set(latestReply.content);
      companionPhaseStore.set('response');
    }

    if ((sawBusyTurn || sawAssistantReply) && !slice.busy) {
      if (sawAssistantReply) {
        companionStreamingStore.set(false);
      } else {
        // The turn ended without text (interrupted or failed): return the card
        // to a usable composer. If the gateway reported a reason, surface it
        // instead of pretending nothing happened.
        companionStreamingStore.set(false);
        companionPhaseStore.set('composer');
        const reason = slice.statusMessage?.trim();
        if (reason) companionCaptureErrorStore.set(reason);
      }
      finishCompanionTurn(turnGeneration);
    }
  };

  const watchCompanionResponse = () => {
    baselineAssistantIds = new Set<string>(
      (watchedSessionId ? getSessionSlice(watchedSessionId)?.messages ?? [] : [])
        .filter((message) => message.role === 'assistant')
        .map((message) => message.id),
    );
    companionStreamGeneration = turnGeneration;
    const unsubSlices = $sessionSlices.subscribe(syncFromSlice);
    if (companionStreamGeneration === turnGeneration) {
      companionStreamCleanup = () => {
        if (responseTimer !== null) {
          clearTimeout(responseTimer);
          responseTimer = null;
        }
        unsubSlices();
      };
    } else {
      // The store emitted synchronously and the turn already ended.
      unsubSlices();
    }
  };

  const armResponseWatchdog = () => {
    responseTimer = setTimeout(() => {
      if (!companionTurns.isCurrent(turnGeneration)) return;
      if (!companionStreamingStore.get()) return;
      finishCompanionTurn(turnGeneration);
      companionStreamingStore.set(false);
      companionPhaseStore.set('composer');
      companionCaptureErrorStore.set('companion.responseTimeout');
    }, COMPANION_RESPONSE_TIMEOUT_MS);
  };

  try {
    // Let the freshly opened session attach its realtime channel before the
    // turn starts; otherwise the host can stream the whole reply into a
    // channel the card is not listening on. Bounded so a stuck gateway cannot
    // hold the prompt hostage.
    const subscriptionReady = watchedSessionId
      ? Promise.race([
          ensureChatSessionSubscription(watchedSessionId),
          new Promise<void>((resolve) => setTimeout(resolve, 12_000)),
        ])
      : Promise.resolve();

    const uploadedAttachments = await uploadCompanionAttachments(
      attachments,
      target,
      turn.signal,
    );
    await subscriptionReady;

    if (!companionTurns.markResponding(turnGeneration)) {
      return { ok: false, error: 'companion.turnCanceled' };
    }
    watchCompanionResponse();

    const hasAudio = uploadedAttachments.some((item) => item.mimeType.startsWith('audio/'));
    const promptBody =
      trimmed ||
      (hasAudio ? AUDIO_FALLBACK_PROMPT : ATTACHMENT_FALLBACK_PROMPT);
    const delivery = deliverSurfaceMessage(promptBody, target, uploadedAttachments);
    companionActiveDelivery = delivery;
    let delivered: boolean;
    try {
      delivered = await delivery;
    } finally {
      if (companionActiveDelivery === delivery) companionActiveDelivery = null;
    }
    if (!delivered) {
      if (companionTurns.isCurrent(turnGeneration)) {
        finishCompanionTurn(turnGeneration);
        companionStreamingStore.set(false);
        companionPhaseStore.set('composer');
        companionCaptureErrorStore.set('surface.error.promptRejected');
      }
      return { ok: false, error: 'surface.error.promptRejected' };
    }
    if (companionTurns.isCurrent(turnGeneration) && !companionTurns.isCanceled(turnGeneration)) {
      companionAttachmentsStore.set([]);
      if (
        companionTurns.stage === 'responding' &&
        companionStreamGeneration === turnGeneration
      ) {
        armResponseWatchdog();
      }
    }
    return { ok: true };
  } catch (error) {
    if (companionTurns.isCurrent(turnGeneration)) {
      finishCompanionTurn(turnGeneration);
      companionStreamingStore.set(false);
      companionPhaseStore.set('composer');
      if (!turn.signal.aborted && !companionTurns.isCanceled(turnGeneration)) {
        companionCaptureErrorStore.set(companionDispatchError(error));
      }
    }
    const canceled = turn.signal.aborted || companionTurns.isCanceled(turnGeneration);
    return {
      ok: false,
      error: canceled ? 'companion.turnCanceled' : companionDispatchError(error),
    };
  }
}

export async function cancelCompanionTurn(sessionId?: string): Promise<boolean> {
  const cancellation = companionTurns.cancel();
  if (cancellation.kind === 'none') {
    return false;
  }

  stopCompanionStreamWatcher(cancellation.generation);
  companionStreamingStore.set(false);
  companionPhaseStore.set('composer');

  if (cancellation.kind === 'abort') {
    companionActiveSessionId = null;
    return true;
  }

  const targetSession =
    sessionId ||
    companionActiveSessionId ||
    chatSessionIdStore.get() ||
    activeSessionIdStore.get();
  const client = getRendererGatewayClient();
  if (!client || !targetSession) {
    finishCompanionTurn(cancellation.generation);
    return false;
  }

  const pendingDelivery = companionActiveDelivery;
  const interrupt = (async () => {
    try {
      // A cancel can arrive while the prompt is still crossing the IPC/gateway
      // boundary. Interrupting before it lands would be a no-op, and the turn
      // would then start after the operator already cancelled it.
      if (pendingDelivery) {
        const delivered = await pendingDelivery;
        if (!delivered) return false;
      }
      if (!companionTurns.isCurrent(cancellation.generation)) return false;
      if (!companionTurns.isCanceled(cancellation.generation)) return false;
      await client.interruptSession({ sessionId: targetSession as SessionId });
      return true;
    } catch {
      return false;
    } finally {
      if (companionTurns.isCurrent(cancellation.generation)) {
        companionActiveSessionId = null;
      }
    }
  })();
  const settled = interrupt.then(
    () => undefined,
    () => undefined,
  );
  companionCancelBarrier = settled;
  try {
    return await interrupt;
  } finally {
    if (companionCancelBarrier === settled) {
      companionCancelBarrier = null;
    }
  }
}

export async function setCompanionVoiceMuted(muted: boolean): Promise<boolean> {
  companionVoiceMutedStore.set(muted);
  try {
    const mod = await import('../settings/DomainRuntimeConsumers');
    return await mod.setGatewayTtsLease('desktop:conversation', !muted);
  } catch {
    return false;
  }
}

export function resetSurfaceExecutorState(): void {
  lastFailedDispatch = null;
  stopCompanionStreamWatcher();
  companionTurns.reset();
  companionCancelBarrier = null;
  companionActiveSessionId = null;
  companionActiveDelivery = null;
  if (activeUploadAbort) {
    activeUploadAbort.abort();
    activeUploadAbort = null;
  }
  if (activeSearchAbort) {
    activeSearchAbort.abort();
    activeSearchAbort = null;
  }
}

function stringValue(data: SurfaceActionDispatch['data'], key: string): string {
  const value = data?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

function accepted(id: string): SurfaceOperationResult {
  surfaceActionErrorStore.set(null);
  surfaceActionErrorDetailStore.set(null);
  return { ok: true, id };
}

function rejected(id: string, errorCode: string, original?: SurfaceActionDispatch): SurfaceOperationResult {
  if (original && original.action !== 'retry') {
    lastFailedDispatch = original;
  }
  return { ok: false, id, error: errorCode };
}

function showPrompt(): void {
  islandModeStore.set('expanded');
  islandViewStore.set('prompt');
}

function completeIslandAction(id: string): SurfaceOperationResult {
  lastFailedDispatch = null;
  islandViewStore.set('overview');
  islandViewPayloadStore.set({});
  return accepted(id);
}

/**
 * Transitions the Island through progressive chunked upload feedback so
 * cancellation via `cancel-upload` aborts the active transfer cleanly.
 */
export async function runTrackedSurfaceUpload(
  id: string,
  uploadRunner: (signal: AbortSignal, reportProgress: (pct: number) => void) => Promise<boolean>,
): Promise<SurfaceOperationResult> {
  if (activeUploadAbort) {
    activeUploadAbort.abort();
  }
  const controller = new AbortController();
  activeUploadAbort = controller;
  islandModeStore.set('expanded');
  islandViewStore.set('uploading');
  islandViewPayloadStore.set({ ...islandViewPayloadStore.get(), progressPct: 0 });

  try {
    const ok = await uploadRunner(controller.signal, (pct) => {
      if (!controller.signal.aborted) {
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        islandViewPayloadStore.set({ ...islandViewPayloadStore.get(), progressPct: clamped });
      }
    });
    if (controller.signal.aborted || activeUploadAbort !== controller) {
      return rejected(id, 'surface.upload_canceled');
    }
    if (!ok) {
      return rejected(id, 'surface.upload_failed');
    }
    return completeIslandAction(id);
  } catch {
    if (controller.signal.aborted) {
      return rejected(id, 'surface.upload_canceled');
    }
    return rejected(id, 'surface.upload_failed');
  } finally {
    if (activeUploadAbort === controller) {
      activeUploadAbort = null;
    }
  }
}

/** Executes a native surface command against its authoritative domain consumer across all 18 DockViewTypes. */
export async function executeSurfaceAction(dispatch: SurfaceActionDispatch): Promise<SurfaceOperationResult> {
  const { id, action, data } = dispatch;
  const sessionId = stringValue(data, 'sessionId');
  const requestId = stringValue(data, 'serverRequestId');

  try {
    if (action === 'approve' || action === 'deny' || action === 'approve-plan') {
      const approved = action !== 'deny';
      if (requestId) {
        return resolveSurfaceServerRequest(requestId, 'approval', {
          choice: approved ? 'allow' : 'deny',
          decision: approved ? 'allow' : 'deny',
          scope: 'once',
        })
          ? completeIslandAction(id)
          : rejected(id, 'surface.request_expired', dispatch);
      }
      const approvalId = stringValue(data, 'approvalId');
      if (approvalId) {
        await resolveGatewayApproval(approvalId, approved ? 'approve' : 'reject', sessionId || undefined);
        return completeIslandAction(id);
      }
      if (action === 'approve-plan') {
        const targetSession = sessionId || chatSessionIdStore.get();
        const planTitle = stringValue(data, 'title') || 'plan';
        if (targetSession && getRendererGatewayClient()) {
          const delivered = await deliverSurfaceMessage(
            `Approve plan: ${planTitle}`,
            createDirectConversationTarget({ id: targetSession, backend: 'gateway' }),
          );
          if (!delivered) return rejected(id, 'surface.prompt_rejected', dispatch);
          return completeIslandAction(id);
        }
      }
      return rejected(id, 'surface.approval_id_required', dispatch);
    }

    if (action === 'answer-question' || action === 'choose-option') {
      const answer = stringValue(data, action === 'choose-option' ? 'option' : 'text');
      if (!answer) {
        return rejected(id, 'surface.clarification_context_required', dispatch);
      }
      if (requestId) {
        return resolveSurfaceServerRequest(requestId, 'clarify', { answer })
          ? completeIslandAction(id)
          : rejected(id, 'surface.request_expired', dispatch);
      }
      const targetSession = sessionId || chatSessionIdStore.get();
      if (targetSession && getRendererGatewayClient()) {
        const delivered = await deliverSurfaceMessage(
          answer,
          createDirectConversationTarget({ id: targetSession, backend: 'gateway' }),
        );
        if (!delivered) return rejected(id, 'surface.prompt_rejected', dispatch);
        return completeIslandAction(id);
      }
      return rejected(id, 'surface.clarification_context_required', dispatch);
    }

    if (action === 'submit-prompt') {
      const text = stringValue(data, 'text');
      if (!text) return rejected(id, 'surface.prompt_required', dispatch);
      const delivered = await deliverSurfaceMessage(text);
      if (!delivered) return rejected(id, 'surface.prompt_rejected', dispatch);
      return completeIslandAction(id);
    }

    if (action === 'open-settings' || action === 'action-settings') {
      const tab = parseDesktopSettingsTab(stringValue(data, 'tab')) ?? 'general';
      openSettings(tab);
      return accepted(id);
    }

    if (
      action === 'action-overview' ||
      action === 'action-empty' ||
      action === 'action-greeting' ||
      action === 'action-confused' ||
      action === 'revise-plan'
    ) {
      showPrompt();
      return accepted(id);
    }

    if (action === 'retry') {
      if (lastFailedDispatch) {
        const replay = lastFailedDispatch;
        lastFailedDispatch = null;
        return executeSurfaceAction(replay);
      }
      if (sessionId) {
        openChatSession(sessionId);
        return completeIslandAction(id);
      }
      return rejected(id, 'surface.session_id_required');
    }

    if (action === 'action-finished') {
      const targetSession = sessionId || chatSessionIdStore.get();
      if (!targetSession) return rejected(id, 'surface.session_id_required', dispatch);
      openChatSession(targetSession);
      return completeIslandAction(id);
    }

    if (action === 'select-upload') {
      const uploadBytesBase64 = stringValue(data, 'uploadBytesBase64');
      const fileName = stringValue(data, 'fileName');
      if (uploadBytesBase64 && fileName) {
        const mimeType = stringValue(data, 'mimeType') || 'application/octet-stream';
        return runTrackedSurfaceUpload(id, async (signal, onProgress) => {
          const binaryStr = atob(uploadBytesBase64);
          const bytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i += 1) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
          const { runGatewayFileUpload } = await import('../settings/DomainRuntimeConsumers');
          const completed = await runGatewayFileUpload(
            {
              name: fileName,
              mimeType,
              bytes,
              sessionId: sessionId || activeSessionIdStore.get() || undefined,
            },
            signal,
            onProgress,
          );
          return Boolean(completed?.ok);
        });
      }
      const selection = await selectFilesForComposer(sessionId || activeSessionIdStore.get() || undefined);
      if (selection.status === 'attached') return completeIslandAction(id);
      if (selection.status === 'canceled') return accepted(id);
      return rejected(id, selection.error, dispatch);
    }

    if (action === 'cancel-upload') {
      if (!activeUploadAbort) {
        return rejected(id, 'surface.upload_not_active', dispatch);
      }
      activeUploadAbort.abort();
      activeUploadAbort = null;
      islandViewStore.set('upload');
      islandViewPayloadStore.set({});
      return accepted(id);
    }

    if (action === 'stop-search') {
      const hadLocalSearch = activeSearchAbort !== null;
      if (activeSearchAbort) {
        activeSearchAbort.abort();
        activeSearchAbort = null;
      }
      const targetSession = sessionId || chatSessionIdStore.get();
      const client = getRendererGatewayClient();
      if (!hadLocalSearch && (!client || !targetSession)) {
        return rejected(id, 'surface.search_context_required', dispatch);
      }
      if (client && targetSession) {
        try {
          await client.interruptSession({ sessionId: targetSession as SessionId });
        } catch {
          return rejected(id, 'surface.search_stop_failed', dispatch);
        }
      }
      chatStreamingStore.set(false);
      return completeIslandAction(id);
    }

    if (action === 'mark-mail-read') {
      const itemId = stringValue(data, 'mailId') || stringValue(data, 'itemId');
      if (!itemId) {
        return rejected(id, 'surface.mail_id_required', dispatch);
      }
      markMailItemRead(itemId);
      for (const group of statusStackGroupsStore.get()) {
        if (group.items.some((entry) => entry.id === itemId)) {
          dismissStatusStackItem(group.kind, itemId);
        }
      }
      return completeIslandAction(id);
    }

    if (action === 'open-result') {
      const resultUrl = stringValue(data, 'resultUrl');
      if (!resultUrl) return rejected(id, 'surface.result_url_required', dispatch);
      const result = await desktopBridge.sendIpc<OpenExternalResult>(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, {
        url: resultUrl,
      });
      if (result?.ok) return completeIslandAction(id);
      return rejected(
        id,
        result?.error === 'invalid_url' ? 'surface.result_url_invalid' : 'surface.result_open_failed',
        dispatch,
      );
    }

    if (action === 'dismiss-error') {
      lastFailedDispatch = null;
      return completeIslandAction(id);
    }

    if (action === 'action-note') {
      const targetPath = stringValue(data, 'path') || activeWorkspaceStore.get()?.path;
      if (!targetPath) {
        return rejected(id, 'surface.workspace_open_failed', dispatch);
      }
      const opened = await desktopBridge.sendIpc<boolean>(IPC_CHANNELS.WORKSPACE_OPEN_EXPLORER, {
        path: targetPath,
      });
      return opened ? completeIslandAction(id) : rejected(id, 'surface.workspace_open_failed', dispatch);
    }

    if (action === 'quick-entry-submit') {
      const ok = await runQuickEntrySubmit(
        stringValue(data, 'text'),
        stringValue(data, 'target') || 'current',
      );
      if (ok) hideFloatingSurface('quick-entry', 'submitted');
      return ok ? accepted(id) : rejected(id, 'surface.prompt_rejected', dispatch);
    }

    if (action === 'quick-entry-dismiss') {
      hideFloatingSurface('quick-entry', 'user-dismiss');
      return accepted(id);
    }

    if (action === 'companion-capture-screen') {
      const ok = await runCompanionScreenCapture();
      return ok ? accepted(id) : rejected(id, 'surface.companion_capture_failed', dispatch);
    }

    if (action === 'companion-submit') {
      const text = stringValue(data, 'text');
      const items = Array.isArray(data?.attachments)
        ? (data.attachments as readonly CompanionAttachmentItem[])
        : companionAttachmentsStore.get();
      const result = await runCompanionSubmit(text, items);
      return result.ok ? accepted(id) : rejected(id, result.error ?? 'surface.prompt_rejected', dispatch);
    }

    if (action === 'companion-cancel') {
      await cancelCompanionTurn(sessionId || undefined);
      return accepted(id);
    }

    if (action === 'companion-toggle-mute') {
      const next = typeof data?.muted === 'boolean' ? data.muted : !companionVoiceMutedStore.get();
      await setCompanionVoiceMuted(next);
      return accepted(id);
    }

    if (action === 'companion-toggle-voice') {
      const currentPhase = companionPhaseStore.get();
      const nextPhase = currentPhase === 'listening' ? 'composer' : 'listening';
      companionPhaseStore.set(nextPhase);
      void import('../settings/DomainRuntimeConsumers')
        .then((mod) => mod.setGatewayVoiceWake({ status: nextPhase === 'listening' ? 'listening' : 'idle' }))
        .catch(() => {});
      return accepted(id);
    }

    if (action === 'companion-reply') {
      companionPhaseStore.set('composer');
      return accepted(id);
    }

    return rejected(id, 'surface.domain_port_unavailable', dispatch);
  } catch (error: unknown) {
    rendererLogger.error(`[SurfaceActionExecutor] Surface action "${action}" failed:`, error);
    return rejected(id, 'surface.domain_action_failed', dispatch);
  }
}
