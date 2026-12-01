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
import {
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
  openChatSession,
  resolveGatewayApproval,
} from '../gateway/GatewayStores';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient';
import { sendConversationMessage } from '../conversation/DesktopConversationService';
import { createDirectConversationTarget } from '../conversation/ConversationStore';
import type { SessionId } from '@zavorth/gateway-client-core';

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

let companionStreamCleanup: (() => void) | null = null;

function stopCompanionStreamWatcher(): void {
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
    };
    companionAttachmentsStore.set([...companionAttachmentsStore.get(), item]);
    return true;
  } catch {
    companionCaptureErrorStore.set('companion.captureFailed');
    return false;
  }
}

async function deliverSurfaceMessage(message: string, sessionId?: string): Promise<boolean> {
  const target = sessionId
    ? createDirectConversationTarget({ id: sessionId, backend: 'gateway' })
    : undefined;
  const result = await sendConversationMessage({ message, target });
  if (result.status === 'rejected') {
    console.error('[SurfaceActionExecutor] Gateway rejected surface message delivery.', {
      sessionId: result.conversationId,
      status: result.status,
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
  return deliverSurfaceMessage(trimmed, sessionId);
}

export async function runCompanionSubmit(
  text: string,
  attachments: readonly CompanionAttachmentItem[] = companionAttachmentsStore.get(),
): Promise<boolean> {
  const trimmed = text.trim();
  if (!trimmed && attachments.length === 0) {
    return false;
  }
  stopCompanionStreamWatcher();
  companionCaptureErrorStore.set(null);
  companionResponseStore.set('');
  companionStreamingStore.set(true);
  companionPhaseStore.set('thinking');

  const priorCount = chatMessagesStore.get().length;
  const syncFromTranscript = () => {
    const messages = chatMessagesStore.get();
    const tail = messages.slice(priorCount).filter((msg) => msg.role === 'assistant');
    const latest = tail[tail.length - 1];
    if (latest && latest.content) {
      companionResponseStore.set(latest.content);
      companionPhaseStore.set('response');
    }
    const stillStreaming = chatStreamingStore.get();
    companionStreamingStore.set(stillStreaming);
    if (!stillStreaming && tail.length > 0) {
      stopCompanionStreamWatcher();
    }
  };

  const unsubMessages = chatMessagesStore.subscribe(syncFromTranscript);
  const unsubStreaming = chatStreamingStore.subscribe(syncFromTranscript);
  companionStreamCleanup = () => {
    unsubMessages();
    unsubStreaming();
  };

  try {
    const attachmentContext =
      attachments.length > 0
        ? `[Attachments: ${attachments.map((item) => item.name).join(', ')}]\n`
        : '';
    const promptBody = `${attachmentContext}${trimmed}`.trim();
    const delivered = await deliverSurfaceMessage(promptBody);
    if (!delivered) {
      stopCompanionStreamWatcher();
      companionStreamingStore.set(false);
      companionPhaseStore.set('composer');
      companionCaptureErrorStore.set('surface.error.promptRejected');
      return false;
    }
    companionAttachmentsStore.set([]);
    return true;
  } catch {
    stopCompanionStreamWatcher();
    companionStreamingStore.set(false);
    companionPhaseStore.set('composer');
    companionCaptureErrorStore.set('surface.error.promptRejected');
    return false;
  }
}

export function resetSurfaceExecutorState(): void {
  lastFailedDispatch = null;
  stopCompanionStreamWatcher();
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
          const delivered = await deliverSurfaceMessage(`Approve plan: ${planTitle}`, targetSession);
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
        const delivered = await deliverSurfaceMessage(answer, targetSession);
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
      const ok = await runCompanionSubmit(text, items);
      return ok ? accepted(id) : rejected(id, 'surface.prompt_rejected', dispatch);
    }

    if (action === 'companion-cancel') {
      stopCompanionStreamWatcher();
      companionStreamingStore.set(false);
      companionPhaseStore.set('composer');
      const targetSession = sessionId || chatSessionIdStore.get();
      const client = getRendererGatewayClient();
      if (client && targetSession) {
        try {
          await client.interruptSession({ sessionId: targetSession as SessionId });
        } catch {
          return accepted(id);
        }
      }
      return accepted(id);
    }

    if (action === 'companion-toggle-mute') {
      const next = typeof data?.muted === 'boolean' ? data.muted : !companionVoiceMutedStore.get();
      companionVoiceMutedStore.set(next);
      void import('../settings/DomainRuntimeConsumers')
        .then((mod) => mod.setGatewayTtsLease('desktop:conversation', !next))
        .catch(() => {});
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
    console.error(`[SurfaceActionExecutor] Surface action "${action}" failed:`, error);
    return rejected(id, 'surface.domain_action_failed', dispatch);
  }
}
