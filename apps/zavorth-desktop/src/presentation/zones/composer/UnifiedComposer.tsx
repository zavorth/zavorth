import React, { useEffect, useRef, useState } from 'react';
import { Icon, useTranslator } from '@zavorth/ui';
import type {
  ClientId,
  ConversationElementContext,
  ConversationTarget,
} from '@zavorth/gateway-client-core';
import {
  ConversationServiceError,
  createConversationClientId,
  type ConversationAttachment,
  type ConversationAttachmentUploadReceipt,
  type ConversationService,
  type ConversationServiceSendResult,
} from '@/core/conversation/ConversationService';
import {
  uploadAttachmentToGateway,
  type UploadTransportClient,
} from '@/core/conversation/DesktopConversationService';
import { selectedConversationStore } from '@/core/conversation/ConversationStore';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import type { MessageRouteCandidate } from '@/core/conversation/MessageRouter';
import { useConversationText } from '../conversations/conversationsI18n';
import type { MentionOption } from '../conversations/MentionAutocomplete';
import { TwoLineComposer } from './TwoLineComposer';

export interface DraftComposerAttachment {
  readonly key: string;
  readonly attachment: ConversationAttachment;
  readonly bytes?: Uint8Array;
  readonly requiresUpload: boolean;
}

export interface PendingSubmissionSnapshot {
  readonly clientId: ClientId;
  readonly target: ConversationTarget;
  readonly body: string;
  readonly rawText: string;
  readonly attachments: readonly ConversationAttachment[];
  readonly draftAttachments: readonly DraftComposerAttachment[];
  readonly mentions: readonly MessageRouteCandidate[];
  readonly elementContext?: ConversationElementContext;
  readonly routeInputs: {
    readonly selectedTarget: ConversationTarget | null;
    readonly activeAgentId?: string;
  };
}

export interface QuotedComposerMessage {
  readonly authorName: string;
  readonly excerpt: string;
}

export interface UnifiedComposerProps {
  readonly service: Pick<ConversationService, 'send'>;
  readonly target: ConversationTarget | null;
  readonly elementContext?: ConversationElementContext;
  readonly mentionOptions?: readonly MentionOption[];
  readonly mentionCandidates?: readonly MessageRouteCandidate[];
  readonly activeAgentId?: string;
  readonly uploadClient?: UploadTransportClient | null;
  readonly disabled?: boolean;
  readonly placeholder?: string;
  readonly quotedMessage?: QuotedComposerMessage | null;
  readonly onClearQuote?: () => void;
  readonly onTypingChange?: (typing: boolean) => void;
  readonly onSent?: (result: ConversationServiceSendResult) => void;
}

class ComposerUploadError extends Error {
  readonly kind: 'disconnected' | 'upload_failed';

  constructor(kind: 'disconnected' | 'upload_failed', message: string) {
    super(message);
    this.name = 'ComposerUploadError';
    this.kind = kind;
  }
}

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  const text = await file.text();
  return new TextEncoder().encode(text);
}

function formatMessageBody(
  rawText: string,
  attachments: readonly ConversationAttachment[],
): string {
  const trimmed = rawText.trim();
  const parts: string[] = [];
  if (trimmed) parts.push(trimmed);
  for (const item of attachments) {
    if (item.textContent !== undefined) {
      parts.push(`[${item.name}]\n${item.textContent}`);
    } else if (item.uploadReceipt) {
      parts.push(`[${item.name} (upload:${item.uploadReceipt.uploadId})]`);
    }
  }
  return parts.join('\n').trim();
}

/**
 * Unified conversation composer backed by the real Zavorth Desktop TwoLineComposer.
 * Routes all conversation sends through ConversationService with an immutable
 * pending submission snapshot across Send and Retry, and streams non-inline
 * attachments over `upload.start`/`upload.chunk`/`upload.complete`.
 */
export const UnifiedComposer: React.FC<UnifiedComposerProps> = ({
  service,
  target,
  elementContext,
  mentionOptions = [],
  mentionCandidates,
  activeAgentId,
  uploadClient,
  disabled = false,
  placeholder,
  quotedMessage = null,
  onClearQuote,
  onTypingChange,
  onSent,
}) => {
  const t = useConversationText();
  const uiT = useTranslator();
  const [draftAttachments, setDraftAttachments] = useState<DraftComposerAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [hasPendingSnapshot, setHasPendingSnapshot] = useState(false);

  const pendingSnapshotRef = useRef<PendingSubmissionSnapshot | null>(null);
  const uploadedReceiptsRef = useRef<Map<string, ConversationAttachmentUploadReceipt>>(new Map());
  const typingActiveRef = useRef(false);
  const typingTimerRef = useRef<number | null>(null);

  const stopTyping = (): void => {
    if (typingTimerRef.current !== null) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (typingActiveRef.current) {
      typingActiveRef.current = false;
      onTypingChange?.(false);
    }
  };

  useEffect(() => {
    return () => {
      stopTyping();
    };
  }, [target?.id]);

  const clearPendingIntent = (): void => {
    pendingSnapshotRef.current = null;
    uploadedReceiptsRef.current.clear();
    setHasPendingSnapshot(false);
  };

  useEffect(() => {
    if (
      pendingSnapshotRef.current
      && (
        !target
        || pendingSnapshotRef.current.target.id !== target.id
        || pendingSnapshotRef.current.target.kind !== target.kind
        || pendingSnapshotRef.current.target.backend !== target.backend
      )
    ) {
      clearPendingIntent();
    }
  }, [target]);

  const buildFrozenSnapshot = (rawText: string): PendingSubmissionSnapshot | null => {
    if (!target) return null;
    if (pendingSnapshotRef.current && pendingSnapshotRef.current.rawText === rawText) {
      return pendingSnapshotRef.current;
    }

    const trimmed = rawText.trim();
    const hasInlineText = draftAttachments.some((entry) => entry.attachment.textContent !== undefined);
    const hasUploadFile = draftAttachments.some((entry) => entry.requiresUpload);
    if (!trimmed && !hasInlineText && !hasUploadFile && !elementContext) {
      return null;
    }

    const attachments = Object.freeze(draftAttachments.map((entry) => Object.freeze({ ...entry.attachment })));
    const inlineBody = formatMessageBody(rawText, attachments);
    const derivedMentions: readonly MessageRouteCandidate[] = mentionCandidates
      ?? mentionOptions.map((option) => ({
        sessionId: option.id,
        agentId: option.handle,
        name: option.label,
      }));
    const frozenMentions = Object.freeze(derivedMentions.map((m) => Object.freeze({ ...m })));
    const frozenDrafts = Object.freeze(draftAttachments.map((d) => Object.freeze({ ...d })));
    const frozenRouteInputs = Object.freeze({
      selectedTarget: selectedConversationStore.get(),
      ...(activeAgentId ? { activeAgentId } : {}),
    });

    const snapshot: PendingSubmissionSnapshot = Object.freeze({
      clientId: createConversationClientId(),
      target,
      body: inlineBody,
      rawText,
      attachments,
      draftAttachments: frozenDrafts,
      mentions: frozenMentions,
      ...(elementContext ? { elementContext: Object.freeze({ ...elementContext }) } : {}),
      routeInputs: frozenRouteInputs,
    });
    pendingSnapshotRef.current = snapshot;
    setHasPendingSnapshot(true);
    return snapshot;
  };

  const resolveSnapshotAttachments = async (
    snapshot: PendingSubmissionSnapshot,
  ): Promise<readonly ConversationAttachment[]> => {
    const resolved: ConversationAttachment[] = [];
    for (const draft of snapshot.draftAttachments) {
      if (!draft.requiresUpload) {
        resolved.push(draft.attachment);
        continue;
      }
      const cacheKey = `${snapshot.clientId}::${draft.key}`;
      let receipt = draft.attachment.uploadReceipt ?? uploadedReceiptsRef.current.get(cacheKey);
      if (!receipt) {
        const client = uploadClient !== undefined ? uploadClient : getRendererGatewayClient();
        if (!client) {
          throw new ComposerUploadError('disconnected', uiT('settings.gateway.disconnected'));
        }
        try {
          receipt = await uploadAttachmentToGateway(client, {
            name: draft.attachment.name,
            mimeType: draft.attachment.mimeType,
            bytes: draft.bytes ?? new Uint8Array(0),
            sessionId: snapshot.target.kind === 'direct' ? snapshot.target.sessionId : undefined,
          });
        } catch (error: unknown) {
          if (error instanceof ComposerUploadError) throw error;
          const detail = error instanceof Error && error.message.trim()
            ? error.message
            : uiT('surface.error.uploadFailed');
          throw new ComposerUploadError('upload_failed', detail);
        }
        uploadedReceiptsRef.current.set(cacheKey, receipt);
      }
      resolved.push({
        ...draft.attachment,
        uploadReceipt: receipt,
      });
    }
    return resolved;
  };

  const submitSnapshot = async (snapshot: PendingSubmissionSnapshot): Promise<boolean> => {
    setSending(true);
    setStatusError(null);
    setStatusNotice(null);
    try {
      const resolvedAttachments = await resolveSnapshotAttachments(snapshot);
      const finalBody = formatMessageBody(snapshot.rawText, resolvedAttachments);
      const result = await service.send({
        target: snapshot.target,
        message: finalBody,
        clientId: snapshot.clientId,
        ...(resolvedAttachments.length > 0 ? { attachments: resolvedAttachments } : {}),
        ...(snapshot.elementContext ? { elementContext: snapshot.elementContext } : {}),
        ...(snapshot.mentions.length > 0 ? { mentions: snapshot.mentions } : {}),
        ...(snapshot.routeInputs.activeAgentId
          ? { activeAgentId: snapshot.routeInputs.activeAgentId }
          : {}),
      });

      if (result.status === 'accepted' || result.status === 'dispatched' || result.status === 'partial') {
        clearPendingIntent();
        setDraftAttachments([]);
        onSent?.(result);
        return true;
      }
      if (result.status === 'queued') {
        clearPendingIntent();
        setDraftAttachments([]);
        setStatusNotice(t('conversations.queuedOffline'));
        onSent?.(result);
        return true;
      }
      if (result.status === 'failed' || result.status === 'rejected') {
        setStatusError(result.error ?? t('conversations.sendFailed'));
        return false;
      }
      setStatusNotice(t('conversations.deliveryUncertain'));
      return false;
    } catch (err) {
      if (err instanceof ComposerUploadError) {
        setStatusError(err.message);
      } else if (err instanceof ConversationServiceError && err.code === 'UNSUPPORTED_BINARY_ATTACHMENT') {
        setStatusError(t('conversations.unsupportedBinaryAttachment'));
      } else {
        setStatusError(err instanceof Error ? err.message : t('conversations.sendFailed'));
      }
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleFilesSelected = async (fileList: readonly File[]): Promise<void> => {
    if (fileList.length === 0) return;
    clearPendingIntent();
    const parsed: DraftComposerAttachment[] = await Promise.all(
      fileList.map(async (file) => {
        const mimeType = file.type || 'application/octet-stream';
        const isTextLike = mimeType.startsWith('text/') || /\.(md|txt|ts|tsx|js|json)$/i.test(file.name);
        if (isTextLike && file.size <= 65_536) {
          const textContent = await file.text();
          return {
            key: `${file.name}:${file.size}:${mimeType}`,
            attachment: {
              name: file.name,
              mimeType,
              size: file.size,
              textContent,
            },
            requiresUpload: false,
          };
        }
        const bytes = await readFileBytes(file);
        return {
          key: `${file.name}:${file.size}:${mimeType}`,
          attachment: {
            name: file.name,
            mimeType,
            size: file.size,
          },
          bytes,
          requiresUpload: true,
        };
      }),
    );
    setDraftAttachments((prev) => {
      const existingKeys = new Set(prev.map((item) => item.key));
      return [...prev, ...parsed.filter((item) => !existingKeys.has(item.key))];
    });
  };

  return (
    <div data-testid="unified-composer" className="shrink-0 bg-zv-canvas">
      {quotedMessage ? (
        <div className="mx-auto flex w-full max-w-[780px] items-center justify-between gap-2 px-6 pt-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-zv-line/80 bg-zv-surface/70 px-3 py-1.5 text-xs">
            <span className="h-3.5 w-0.5 shrink-0 rounded-full bg-zv-primary/60" aria-hidden="true" />
            <span className="shrink-0 font-semibold text-zv-primary">{quotedMessage.authorName}</span>
            <span className="truncate text-zv-muted">{quotedMessage.excerpt}</span>
          </div>
          {onClearQuote ? (
            <button
              type="button"
              onClick={onClearQuote}
              aria-label="Cancel reply"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
            >
              <Icon name="chrome.x" size={12} />
            </button>
          ) : null}
        </div>
      ) : null}

      {draftAttachments.length > 0 || (statusError && hasPendingSnapshot) ? (
        <div className="mx-auto flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2 px-6 pt-2">
          <div className="flex flex-wrap gap-1.5">
            {draftAttachments.map((entry, idx) => (
              <span
                key={`${entry.key}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-surface px-2.5 py-0.5 text-xs text-zv-secondary"
              >
                <span className="max-w-[180px] truncate">{entry.attachment.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    clearPendingIntent();
                    setDraftAttachments((prev) => prev.filter((_, i) => i !== idx));
                  }}
                  aria-label={`${t('conversations.removeAttachment')} ${entry.attachment.name}`}
                  className="text-zv-muted hover:text-zv-primary"
                >
                  <Icon name="chrome.x" size={12} />
                </button>
              </span>
            ))}
          </div>
          {statusError && hasPendingSnapshot && pendingSnapshotRef.current ? (
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                if (pendingSnapshotRef.current) {
                  void submitSnapshot(pendingSnapshotRef.current);
                }
              }}
              className="rounded-full bg-zv-warning-solid px-2.5 py-1 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              {t('conversations.retrySameIntent')}
            </button>
          ) : null}
        </div>
      ) : null}

      <TwoLineComposer
        conversationMode={{
          placeholder: placeholder ?? t('conversations.composerPlaceholder'),
          sendButtonSrLabel: t('conversations.send'),
          disabled: !target || disabled || sending,
          hasExternalAttachments: draftAttachments.length > 0 || Boolean(elementContext),
          mentionOptions,
          onFilesSelected: (files) => {
            void handleFilesSelected(files);
          },
          onPromptChange: (nextPrompt) => {
            if (!onTypingChange || !target) return;
            const hasText = nextPrompt.trim().length > 0;
            if (!hasText) {
              stopTyping();
              return;
            }
            if (!typingActiveRef.current) {
              typingActiveRef.current = true;
              onTypingChange(true);
            }
            if (typingTimerRef.current !== null) {
              window.clearTimeout(typingTimerRef.current);
            }
            typingTimerRef.current = window.setTimeout(() => {
              typingTimerRef.current = null;
              if (typingActiveRef.current) {
                typingActiveRef.current = false;
                onTypingChange(false);
              }
            }, 2500);
          },
          onSend: async ({ text }) => {
            if (!target || sending || disabled) return false;
            stopTyping();
            const quotePrefix = quotedMessage
              ? `> **${quotedMessage.authorName}:** ${quotedMessage.excerpt.replace(/\r?\n/g, ' ')}\n\n`
              : '';
            const snapshot = buildFrozenSnapshot(`${quotePrefix}${text}`);
            if (!snapshot) return false;
            const ok = await submitSnapshot(snapshot);
            if (ok && quotedMessage) {
              onClearQuote?.();
            }
            return ok;
          },
        }}
      />

      {statusNotice ? (
        <div role="status" className="mx-auto w-full max-w-[780px] px-7 pb-2 text-xs text-zv-muted">
          {statusNotice}
        </div>
      ) : null}
      {statusError ? (
        <div role="alert" className="mx-auto w-full max-w-[780px] px-7 pb-2 text-xs text-zv-danger">
          {t('conversations.errorPrefix')} {statusError}
        </div>
      ) : null}
    </div>
  );
};
