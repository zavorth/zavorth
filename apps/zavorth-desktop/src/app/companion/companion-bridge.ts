import { useEffect } from 'react';
import type { ConversationTarget } from '@zavorth/gateway-client-core';
import type { CompanionAttachmentItem } from '@zavorth/ui';
import { createNewSession } from '@/core/session/SessionBus';
import { $sessionSlices, getSessionSlice } from '@/core/session/sessionSliceStore';
import {
  chatSessionIdStore,
  openChatSession,
} from '@/core/gateway/GatewayStores';
import { getWorkspaceGatewayPort } from '@/core/gateway/IWorkspaceGatewayPort';
import {
  createDirectConversationTarget,
  selectedConversationStore,
} from '@/core/conversation/ConversationStore';
import {
  cancelCompanionTurn,
  runCompanionSubmit,
  setCompanionVoiceMuted,
  type CompanionDispatchResult,
} from '@/core/surfaces/SurfaceActionExecutor';
import {
  companionCaptureErrorStore,
  companionPhaseStore,
  companionResponseStore,
  companionStreamingStore,
} from '@/core/surfaces/FloatingSurfaceBus';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

type CompanionStreamEvent =
  | { readonly type: 'thinking' }
  | { readonly type: 'token'; readonly token: string }
  | {
      readonly type: 'action';
      readonly label: string;
      readonly kind: 'app' | 'project';
      readonly done: boolean;
    }
  | { readonly type: 'completed' }
  | { readonly type: 'reset' }
  | { readonly type: 'error'; readonly message: string };

function pushCompanionEvent(event: CompanionStreamEvent): void {
  getSurfaceDesktopApi()?.companion?.pushEvent?.(event);
}

/**
 * Mirrors the foreground turn's progress into the floating Companion card.
 *
 * The Companion window is a separate renderer, so the main window owns the
 * agent turn and forwards only the distilled stream: phase signals, active tool
 * actions, text deltas, and terminal events.
 */
export function startCompanionEventBridge(): () => void {
  let lastPhase = companionPhaseStore.get();
  let lastResponse = companionResponseStore.get();
  let lastStreaming = companionStreamingStore.get();
  let lastToolSignature = '';

  const unsubscribePhase = companionPhaseStore.subscribe((phase) => {
    if (phase === lastPhase) return;
    lastPhase = phase;
    if (phase === 'thinking') {
      lastToolSignature = '';
      pushCompanionEvent({ type: 'thinking' });
    } else if (phase === 'composer') {
      lastToolSignature = '';
      pushCompanionEvent({ type: 'reset' });
    }
  });

  const unsubscribeResponse = companionResponseStore.subscribe((text) => {
    if (text === lastResponse) return;
    if (text.startsWith(lastResponse)) {
      const delta = text.slice(lastResponse.length);
      if (delta) pushCompanionEvent({ type: 'token', token: delta });
    } else {
      pushCompanionEvent({ type: 'reset' });
      if (text) pushCompanionEvent({ type: 'token', token: text });
    }
    lastResponse = text;
  });

  const unsubscribeStreaming = companionStreamingStore.subscribe((streaming) => {
    if (streaming === lastStreaming) return;
    lastStreaming = streaming;
    if (!streaming) {
      lastToolSignature = '';
      pushCompanionEvent({ type: 'completed' });
    }
  });

  // Dispatch/upload/capture failures land in this store. The card renderer is
  // a different window, so forward the key and let it translate locally.
  let lastError = companionCaptureErrorStore.get();
  const unsubscribeError = companionCaptureErrorStore.subscribe((message) => {
    if (message === lastError) return;
    lastError = message;
    if (message) pushCompanionEvent({ type: 'error', message });
  });

  const unsubscribeSlices = $sessionSlices.subscribe(() => {
    if (!companionStreamingStore.get()) return;
    const sessionId = chatSessionIdStore.get();
    if (!sessionId) return;
    const slice = getSessionSlice(sessionId);
    if (!slice || slice.toolCalls.length === 0) return;

    const activeTool =
      slice.toolCalls.find((tc) => tc.status === 'running' || tc.status === 'pending') ??
      slice.toolCalls[slice.toolCalls.length - 1];
    if (!activeTool) return;

    const done =
      activeTool.status === 'success' || activeTool.status === 'error';
    const sig = `${activeTool.id}:${activeTool.toolName}:${done ? '1' : '0'}`;
    if (sig === lastToolSignature) return;
    lastToolSignature = sig;

    pushCompanionEvent({
      type: 'action',
      label: activeTool.toolName,
      kind: 'project',
      done,
    });
  });

  return () => {
    unsubscribePhase();
    unsubscribeResponse();
    unsubscribeStreaming();
    unsubscribeError();
    unsubscribeSlices();
  };
}

/**
 * Delivers a prompt (and any attached images/captures) from the floating
 * Companion into the same conversation the main window is looking at.
 */
export async function dispatchCompanionPrompt(
  prompt: string,
  attachments: readonly CompanionAttachmentItem[] = [],
): Promise<CompanionDispatchResult> {
  const clean = prompt.trim();
  if (!clean && attachments.length === 0) {
    return { ok: false, error: 'companion.empty' };
  }

  try {
    const liveGateway = getWorkspaceGatewayPort().isLive();
    const selected = selectedConversationStore.get();
    let target: ConversationTarget;
    let sessionId: string;

    if (!selected || selected.kind !== 'direct') {
      sessionId = await createNewSession();
      target = createDirectConversationTarget({
        id: sessionId,
        backend: liveGateway ? 'gateway' : 'local',
      });
    } else if (liveGateway && selected.backend !== 'gateway') {
      sessionId = selected.sessionId;
      target = createDirectConversationTarget({
        id: sessionId,
        backend: 'gateway',
      });
    } else {
      sessionId = selected.sessionId;
      target = selected;
    }

    if (chatSessionIdStore.get() !== sessionId) {
      openChatSession(sessionId);
    }

    return await runCompanionSubmit(clean, attachments, target);
  } catch (error) {
    rendererLogger.error('[CompanionBridge] Prompt dispatch failed:', error);
    companionStreamingStore.set(false);
    companionPhaseStore.set('composer');
    const raw = error instanceof Error ? error.message.trim() : '';
    const errorKey = raw.length > 0 ? raw.slice(0, 400) : 'surface.error.promptRejected';
    companionCaptureErrorStore.set(errorKey);
    return { ok: false, error: errorKey };
  }
}

/**
 * Main-window half of the Companion bridge. Mounted once by the shell; the
 * dedicated Companion window must never run it, or the same prompt would be
 * dispatched twice.
 */
export function useCompanionBridge(): void {
  useEffect(() => {
    const api = getSurfaceDesktopApi()?.companion;
    const stopEventBridge = startCompanionEventBridge();

    const unsubscribeAction = api?.onAction?.((payload) => {
      const requestId = typeof payload?.requestId === 'string' ? payload.requestId : '';
      const prompt = typeof payload?.prompt === 'string' ? payload.prompt.trim() : '';
      const attachments = Array.isArray(payload?.attachments) ? payload.attachments : [];
      if (!prompt && attachments.length === 0) {
        if (requestId) {
          api?.reportDispatchResult?.(requestId, { ok: false, error: 'companion.empty' });
        }
        return;
      }
      void dispatchCompanionPrompt(prompt, attachments).then((result) => {
        // End-to-end ack: the card keeps the input and attachments until the
        // main window confirms the gateway accepted the turn.
        if (requestId) api?.reportDispatchResult?.(requestId, result);
      });
    });

    const unsubscribeCancel = api?.onCancel?.(() => {
      void cancelCompanionTurn();
    });

    const unsubscribeVoiceMuted = api?.onVoiceMuted?.((payload) => {
      void setCompanionVoiceMuted(Boolean(payload?.muted));
    });

    // Re-apply the persisted mute on startup so a muted card never re-arms TTS.
    const settingsPromise = api?.getSettings?.();
    if (settingsPromise) {
      void settingsPromise
        .then((settings) => {
          if (settings?.voiceMuted === true) {
            void setCompanionVoiceMuted(true);
          }
        })
        .catch(() => {});
    }

    return () => {
      unsubscribeAction?.();
      unsubscribeCancel?.();
      unsubscribeVoiceMuted?.();
      stopEventBridge();
    };
  }, []);
}
