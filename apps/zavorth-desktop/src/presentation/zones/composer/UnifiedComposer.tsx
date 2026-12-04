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
import { MentionAutocomplete, type MentionOption } from '../conversations/MentionAutocomplete';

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
  readonly onSent?: (result: ConversationServiceSendResult) => void;
}

const QUICK_EMOJIS = [
  String.fromCodePoint(0x1f44d),
  String.fromCodePoint(0x1f680),
  String.fromCodePoint(0x2705),
  String.fromCodePoint(0x1f440),
  String.fromCodePoint(0x1f525),
] as const;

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
 * Unified conversation composer routed exclusively through ConversationService.
 * Freezes one immutable pending submission snapshot across Send, Enter, and Retry
 * so unresolved deliveries are never duplicated or silently mutated, and streams
 * non-inline attachments over `upload.start`/`upload.chunk`/`upload.complete`.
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
  onSent,
}) => {
  const t = useConversationText();
  const uiT = useTranslator();
  const [text, setText] = useState('');
  const [draftAttachments, setDraftAttachments] = useState<DraftComposerAttachment[]>([]);
  const [showEmoji, setShowEmoji] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [sending, setSending] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [hasPendingSnapshot, setHasPendingSnapshot] = useState(false);

  const pendingSnapshotRef = useRef<PendingSubmissionSnapshot | null>(null);
  const uploadedReceiptsRef = useRef<Map<string, ConversationAttachmentUploadReceipt>>(new Map());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const filteredMentions = mentionQuery === null
    ? []
    : mentionOptions.filter((option) =>
        option.handle.toLowerCase().includes(mentionQuery.toLowerCase())
        || option.label.toLowerCase().includes(mentionQuery.toLowerCase()),
      );

  const buildFrozenSnapshot = (): PendingSubmissionSnapshot | null => {
    if (!target) return null;
    if (pendingSnapshotRef.current) return pendingSnapshotRef.current;

    const trimmed = text.trim();
    const hasInlineText = draftAttachments.some((entry) => entry.attachment.textContent !== undefined);
    const hasUploadFile = draftAttachments.some((entry) => entry.requiresUpload);
    if (!trimmed && !hasInlineText && !hasUploadFile && !elementContext) {
      return null;
    }

    const attachments = Object.freeze(draftAttachments.map((entry) => Object.freeze({ ...entry.attachment })));
    const inlineBody = formatMessageBody(text, attachments);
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
      rawText: text,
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

  const submitCurrentIntent = async (): Promise<void> => {
    if (!target || sending || disabled) return;
    const snapshot = buildFrozenSnapshot();
    if (!snapshot) return;

    setSending(true);
    setStatusError(null);
    setStatusNotice(t('conversations.statusPending'));

    try {
      const resolvedAttachments = await resolveSnapshotAttachments(snapshot);
      const finalBody = formatMessageBody(snapshot.rawText, resolvedAttachments);

      const result = await service.send({
        target: snapshot.target,
        message: finalBody,
        clientId: snapshot.clientId,
        ...(resolvedAttachments.length > 0 ? { attachments: resolvedAttachments } : {}),
        ...(snapshot.mentions.length > 0 ? { mentionCandidates: snapshot.mentions } : {}),
        ...(snapshot.routeInputs.activeAgentId ? { activeAgentId: snapshot.routeInputs.activeAgentId } : {}),
        ...(snapshot.elementContext ? { elementContext: snapshot.elementContext } : {}),
      });

      clearPendingIntent();
      setText('');
      setDraftAttachments([]);
      setMentionQuery(null);
      setStatusNotice(null);
      onSent?.(result);
    } catch (error: unknown) {
      if (error instanceof ConversationServiceError) {
        if (error.code === 'idempotency_conflict') {
          setStatusError(t('conversations.statusConflict'));
        } else if (error.code === 'idempotency_pending' || error.code === 'idempotency_unresolved') {
          setStatusError(t('conversations.statusReconcile'));
        } else {
          setStatusError(error.message);
        }
      } else if (error instanceof ComposerUploadError) {
        setStatusError(error.message || uiT('surface.error.uploadFailed'));
      } else {
        setStatusError(error instanceof Error && error.message.trim() ? error.message : uiT('common.error'));
      }
      setStatusNotice(null);
    } finally {
      setSending(false);
    }
  };

  const applyMention = (option: MentionOption): void => {
    clearPendingIntent();
    const replaced = text.replace(/@([^\s@]*)$/, `@${option.handle} `);
    setText(replaced);
    setMentionQuery(null);
    setMentionIndex(0);
  };

  const handleTextChange = (next: string): void => {
    if (next !== text) {
      clearPendingIntent();
    }
    setText(next);
    const match = /@([^\s@]*)$/.exec(next);
    setMentionQuery(match ? match[1] ?? '' : null);
    setMentionIndex(0);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (filteredMentions.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setMentionIndex((idx) => (idx + 1) % filteredMentions.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setMentionIndex((idx) => (idx - 1 + filteredMentions.length) % filteredMentions.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        applyMention(filteredMentions[mentionIndex] ?? filteredMentions[0]!);
        return;
      }
      if (event.key === 'Escape') {
        setMentionQuery(null);
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitCurrentIntent();
    }
  };

  return (
    <div className="px-6 pb-4 pt-2" data-testid="unified-composer">
      <div className="mx-auto w-full max-w-3xl">
        <MentionAutocomplete
          options={filteredMentions}
          activeIndex={mentionIndex}
          onSelect={applyMention}
        />

        {draftAttachments.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {draftAttachments.map((entry) => (
              <span
                key={entry.key}
                className="inline-flex items-center gap-1 rounded-full border border-zv-line bg-zv-surface px-2.5 py-0.5 text-xs text-zv-primary"
              >
                <span>{entry.attachment.name}</span>
                <button
                  type="button"
                  aria-label={`${uiT('action.dismiss')} ${entry.attachment.name}`}
                  onClick={() => {
                    clearPendingIntent();
                    setDraftAttachments((prev) => prev.filter((item) => item.key !== entry.key));
                  }}
                  className="inline-flex items-center text-zv-muted hover:text-zv-primary"
                >
                  <Icon name="chrome.x" size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="rounded-[22px] border border-zv-line bg-zv-surface px-3.5 py-2 shadow-[0_2px_12px_rgba(0,0,0,0.05)] transition-colors focus-within:border-zv-line-strong">
          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={async (e) => {
                const fileList = Array.from(e.target.files ?? []);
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
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label={t('conversations.attach')}
              className="mb-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
            >
              <Icon name="chrome.plus" size={16} />
            </button>

            <textarea
              rows={1}
              value={text}
              disabled={!target || disabled || sending}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder ?? t('conversations.composerPlaceholder')}
              aria-label={placeholder ?? t('conversations.composerPlaceholder')}
              className="max-h-36 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-[13.5px] leading-5 text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />

            <div className="mb-0.5 flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleTextChange(`${text}@`)}
                aria-label={t('conversations.mention')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
              >
                @
              </button>
              <button
                type="button"
                onClick={() => setShowEmoji((open) => !open)}
                aria-label={t('conversations.emoji')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
              >
                <Icon name="chrome.sparkles" size={14} />
              </button>
              {showEmoji ? (
                <div className="flex items-center gap-1 rounded-full border border-zv-line bg-zv-canvas px-2 py-0.5 shadow-sm">
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        clearPendingIntent();
                        setText((prev) => `${prev}${emoji}`);
                        setShowEmoji(false);
                      }}
                      className="text-sm transition-transform hover:scale-110"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              ) : null}
              {statusError && hasPendingSnapshot ? (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void submitCurrentIntent()}
                  className="rounded-full bg-zv-warning-solid px-2.5 py-1 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
                >
                  {t('conversations.retrySameIntent')}
                </button>
              ) : null}
              <button
                type="button"
                disabled={!target || disabled || sending}
                onClick={() => void submitCurrentIntent()}
                aria-label={t('conversations.send')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-zv-primary text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-35"
              >
                <svg
                  aria-hidden="true"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 19V5" />
                  <path d="m5 12 7-7 7 7" />
                </svg>
                <span className="sr-only">{t('conversations.send')}</span>
              </button>
            </div>
          </div>
        </div>

        {statusNotice ? (
          <div role="status" className="mt-1.5 px-2 text-xs text-zv-muted">
            {statusNotice}
          </div>
        ) : null}
        {statusError ? (
          <div role="alert" className="mt-1.5 px-2 text-xs text-zv-danger">
            {t('conversations.errorPrefix')} {statusError}
          </div>
        ) : null}
      </div>
    </div>
  );
};
