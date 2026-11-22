import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator, useToast } from '@zavorth/ui';
import {
  IconX,
  IconRotateClockwise,
  IconFileText,
  IconHistory,
  IconCheck,
  IconGitBranch,
} from '@tabler/icons-react';
import {
  sessionsStore,
  botSessionsStore,
  activeSessionIdStore,
} from '../../../core/session/SessionBus';
import { patchSessionSlice } from '../../../core/session/sessionSliceStore';
import {
  sessionCheckpointLedger,
  type SessionCheckpoint,
} from '../../../core/session/checkpointClient';
import { getWorkspaceGatewayPort } from '../../../core/gateway/IWorkspaceGatewayPort';
import { rollbackFileChange } from '../../../core/studio/StudioGateway';
import type { WorkspaceMessage, ToolCallExecution } from '../../../core/session/types';

export type RewindScope = 'conversation' | 'files' | 'both';

export interface RewindPickerModalProps {
  readonly sessionId?: string;
  readonly isOpen?: boolean;
  readonly onClose?: () => void;
  readonly anchoredMessageIndex?: number | null;
}

interface RewindTargetTurn {
  readonly index: number;
  readonly messageId: string;
  readonly label: string;
  readonly timestamp: number;
  readonly role: 'user' | 'assistant';
}

function extractTouchedFilesFromMessages(
  messages: readonly WorkspaceMessage[],
  fromIndex: number
): readonly string[] {
  const filesSet = new Set<string>();

  for (let i = fromIndex; i < messages.length; i++) {
    const msg = messages[i];
    if (!msg) continue;

    // Check tool calls
    if (msg.toolCalls && msg.toolCalls.length > 0) {
      for (const tc of msg.toolCalls) {
        const rawArgs = tc.args;
        if (!rawArgs || typeof rawArgs !== 'object') continue;

        const pathVal =
          typeof rawArgs.path === 'string'
            ? rawArgs.path
            : typeof rawArgs.file === 'string'
            ? rawArgs.file
            : typeof rawArgs.filePath === 'string'
            ? rawArgs.filePath
            : undefined;

        if (pathVal && pathVal.trim().length > 0) {
          filesSet.add(pathVal.trim());
        }
      }
    }

    // Check code citations
    if (msg.codeCitations && msg.codeCitations.length > 0) {
      for (const cit of msg.codeCitations) {
        if (cit.filePath && cit.filePath.trim().length > 0) {
          filesSet.add(cit.filePath.trim());
        }
      }
    }
  }

  return Array.from(filesSet);
}

export const RewindPickerModal: React.FC<RewindPickerModalProps> = ({
  sessionId: propSessionId,
  isOpen: propIsOpen,
  onClose,
  anchoredMessageIndex: propAnchoredIndex,
}) => {
  const t = useTranslator();
  const toast = useToast();

  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [internalAnchoredIndex, setInternalAnchoredIndex] = useState<number | null>(null);

  const [selectedScope, setSelectedScope] = useState<RewindScope>('both');
  const [selectedTargetIndex, setSelectedTargetIndex] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Listen for window event 'zavorth:open-rewind-picker' (e.g. from TwoLineComposer Double-Esc)
  useEffect(() => {
    const handleOpenEvent = (event: Event): void => {
      const customEvent = event as CustomEvent<{ messageIndex?: number } | undefined>;
      if (typeof customEvent.detail?.messageIndex === 'number') {
        setInternalAnchoredIndex(customEvent.detail.messageIndex);
      } else {
        setInternalAnchoredIndex(null);
      }
      setInternalIsOpen(true);
    };

    window.addEventListener('zavorth:open-rewind-picker', handleOpenEvent);
    return () => {
      window.removeEventListener('zavorth:open-rewind-picker', handleOpenEvent);
    };
  }, []);

  const isOpen = propIsOpen !== undefined ? propIsOpen : internalIsOpen;
  const effectiveAnchoredIndex =
    propAnchoredIndex !== undefined ? propAnchoredIndex : internalAnchoredIndex;

  const allSessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const effectiveSessionId = propSessionId || activeSessionId;

  const currentSession = useMemo(
    () => [...allSessions, ...botSessions].find((s) => s.id === effectiveSessionId),
    [allSessions, botSessions, effectiveSessionId]
  );

  const messages: readonly WorkspaceMessage[] = useMemo(
    () => currentSession?.messages ?? [],
    [currentSession?.messages]
  );

  // Build candidate checkpoints / user turns for rollback
  const candidateTurns: readonly RewindTargetTurn[] = useMemo(() => {
    const turns: RewindTargetTurn[] = [];

    messages.forEach((msg, idx) => {
      if (msg.role === 'user') {
        const preview = msg.content.trim().slice(0, 60) || `Turn #${turns.length + 1}`;
        turns.push({
          index: idx,
          messageId: msg.id,
          label: preview,
          timestamp: msg.timestamp,
          role: 'user',
        });
      }
    });

    return turns;
  }, [messages]);

  // Set initial selected target turn index
  useEffect(() => {
    if (typeof effectiveAnchoredIndex === 'number') {
      setSelectedTargetIndex(effectiveAnchoredIndex);
    } else if (candidateTurns.length > 0) {
      // Default to the previous-to-last user turn or the latest turn
      const defaultTurn = candidateTurns[candidateTurns.length - 1];
      if (defaultTurn) {
        setSelectedTargetIndex(defaultTurn.index);
      }
    } else {
      setSelectedTargetIndex(null);
    }
  }, [effectiveAnchoredIndex, candidateTurns]);

  // Compute touched files after the selected target index
  const touchedFiles: readonly string[] = useMemo(() => {
    if (selectedTargetIndex === null || messages.length === 0) {
      return [];
    }

    const filesFromMsgs = extractTouchedFilesFromMessages(messages, selectedTargetIndex + 1);

    // Also check checkpoints ledger if available
    try {
      const checkpoints: readonly SessionCheckpoint[] =
        sessionCheckpointLedger.listCheckpoints(effectiveSessionId);
      const ledgerFiles = new Set<string>(filesFromMsgs);
      for (const cp of checkpoints) {
        if (cp.turnIndex > selectedTargetIndex && cp.filesModified) {
          for (const f of cp.filesModified) {
            ledgerFiles.add(f);
          }
        }
      }
      return Array.from(ledgerFiles);
    } catch (err) {
      console.warn('[RewindPickerModal] Checkpoint ledger scan error:', err);
      return filesFromMsgs;
    }
  }, [selectedTargetIndex, messages, effectiveSessionId]);

  const handleClose = useCallback(() => {
    setInternalIsOpen(false);
    setInternalAnchoredIndex(null);
    onClose?.();
  }, [onClose]);

  // Handle Escape key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  const handleRestore = useCallback(async () => {
    if (!currentSession || selectedTargetIndex === null) return;

    setIsBusy(true);
    try {
      // 1. Rollback files if requested
      if (selectedScope === 'files' || selectedScope === 'both') {
        for (const filePath of touchedFiles) {
          try {
            await rollbackFileChange(filePath);
          } catch (fileErr) {
            console.error(`[RewindPickerModal] Failed to rollback file ${filePath}:`, fileErr);
          }
        }
      }

      // 2. Rollback conversation messages if requested
      if (selectedScope === 'conversation' || selectedScope === 'both') {
        const survivingMessages = currentSession.messages.slice(0, selectedTargetIndex + 1);

        // Update sessionsStore
        sessionsStore.set(
          sessionsStore.get().map((s) =>
            s.id === currentSession.id
              ? { ...s, messages: survivingMessages, updatedAt: Date.now() }
              : s
          )
        );

        // Update botSessionsStore if it's a bot session
        botSessionsStore.set(
          botSessionsStore.get().map((s) =>
            s.id === currentSession.id
              ? { ...s, messages: survivingMessages, updatedAt: Date.now() }
              : s
          )
        );

        // Update session slice
        patchSessionSlice(currentSession.id, { messages: survivingMessages });

        // Update checkpoint ledger if registered
        try {
          const targetMsg = currentSession.messages[selectedTargetIndex];
          if (targetMsg) {
            const checkpoints = sessionCheckpointLedger.listCheckpoints(currentSession.id);
            const matchingCp = checkpoints.find((cp) => cp.messageIds.includes(targetMsg.id));
            if (matchingCp) {
              sessionCheckpointLedger.calculateRollback(currentSession.id, matchingCp.id);
            }
          }
        } catch (cpErr) {
          console.warn('[RewindPickerModal] Checkpoint ledger update skipped:', cpErr);
        }

        // Notify gateway port if active
        try {
          const port = getWorkspaceGatewayPort();
          if (port.isLive?.()) {
            const targetMsg = currentSession.messages[selectedTargetIndex];
            if (targetMsg) {
              await port.rewindSession({
                sessionId: currentSession.id,
                targetRowId: targetMsg.id,
                confirmTruncate: true,
              });
            }
          }
        } catch (gwErr) {
          console.warn('[RewindPickerModal] Gateway rewind notification skipped:', gwErr);
        }
      }

      toast.success(
        selectedScope === 'files'
          ? t('toast.success.fileRolledBack')
          : t('toast.success.sessionDuplicated')
      );
      handleClose();
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Rollback operation failed';
      console.error('[RewindPickerModal] Restore error:', error);
      toast.error(errorMsg);
    } finally {
      setIsBusy(false);
    }
  }, [
    currentSession,
    selectedTargetIndex,
    selectedScope,
    touchedFiles,
    t,
    toast,
    handleClose,
  ]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewind-picker-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-xl bg-zv-surface border border-zv-line rounded-xl shadow-zv-xl flex flex-col overflow-hidden max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zv-line bg-zv-raised shrink-0">
          <div className="flex items-center gap-3">
            <div className="size-8 rounded-lg bg-zv-sunken border border-zv-line flex items-center justify-center text-zv-primary">
              <IconHistory size={16} />
            </div>
            <div>
              <h2 id="rewind-picker-title" className="text-sm font-semibold text-zv-primary flex items-center gap-2">
                <span>{t('rewind.title')}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zv-sunken text-zv-muted border border-zv-line">
                  {t('rewind.shortcutHint')}
                </span>
              </h2>
              <p className="text-xs text-zv-muted mt-0.5">{t('rewind.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="size-7 rounded flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            aria-label={t('action.cancel')}
          >
            <IconX size={14} />
          </button>
        </div>

        {/* Scope Selector: Conversation only | Code only | Code and conversation */}
        <div className="p-4 border-b border-zv-line bg-zv-canvas/50 shrink-0">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setSelectedScope('conversation')}
              className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                selectedScope === 'conversation'
                  ? 'bg-zv-raised border-zv-primary/40 text-zv-primary shadow-xs'
                  : 'bg-zv-sunken border-zv-line text-zv-muted hover:text-zv-primary hover:border-zv-line-subtle'
              }`}
            >
              <div className="text-xs font-semibold">{t('rewind.scope.chatOnly')}</div>
              <div className="text-[10px] text-zv-muted line-clamp-2 mt-1">
                {t('rewind.scope.chatOnlyDesc')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedScope('files')}
              className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                selectedScope === 'files'
                  ? 'bg-zv-raised border-zv-primary/40 text-zv-primary shadow-xs'
                  : 'bg-zv-sunken border-zv-line text-zv-muted hover:text-zv-primary hover:border-zv-line-subtle'
              }`}
            >
              <div className="text-xs font-semibold">{t('rewind.scope.codeOnly')}</div>
              <div className="text-[10px] text-zv-muted line-clamp-2 mt-1">
                {t('rewind.scope.codeOnlyDesc')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedScope('both')}
              className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                selectedScope === 'both'
                  ? 'bg-zv-raised border-zv-primary/40 text-zv-primary shadow-xs'
                  : 'bg-zv-sunken border-zv-line text-zv-muted hover:text-zv-primary hover:border-zv-line-subtle'
              }`}
            >
              <div className="text-xs font-semibold">{t('rewind.scope.chatAndCode')}</div>
              <div className="text-[10px] text-zv-muted line-clamp-2 mt-1">
                {t('rewind.scope.chatAndCodeDesc')}
              </div>
            </button>
          </div>
        </div>

        {/* Turn Checkpoint List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2">
          {candidateTurns.length === 0 ? (
            <div className="py-10 text-center text-zv-muted text-xs font-mono">
              {t('rewind.empty')}
            </div>
          ) : (
            candidateTurns.map((turn) => {
              const isSelected = turn.index === selectedTargetIndex;
              return (
                <div
                  key={turn.messageId}
                  onClick={() => setSelectedTargetIndex(turn.index)}
                  className={`p-3 rounded-lg border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-zv-raised border-zv-accent-solid/60 shadow-xs ring-1 ring-zv-accent-solid/30'
                      : 'bg-zv-sunken/60 border-zv-line hover:border-zv-line-subtle hover:bg-zv-sunken'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-zv-primary truncate">
                        {turn.label}
                      </span>
                      <span className="text-[10px] font-mono text-zv-muted shrink-0">
                        turn #{turn.index + 1}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-zv-muted shrink-0">
                      {new Date(turn.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              );
            })
          )}

          {/* Touched Files Summary Section */}
          {touchedFiles.length > 0 && (
            <div className="mt-3 pt-3 border-t border-zv-line flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-zv-secondary font-medium">
                <IconFileText size={12} className="text-zv-muted shrink-0" />
                <span>{t('rewind.filesAffected', { count: touchedFiles.length })}</span>
              </div>
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {touchedFiles.map((file) => (
                  <span
                    key={file}
                    className="px-1.5 py-0.5 rounded bg-zv-canvas text-[10px] font-mono text-zv-muted border border-zv-line truncate max-w-xs"
                    title={file}
                  >
                    {file}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-zv-line bg-zv-raised shrink-0">
          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-1.5 rounded-lg border border-zv-line bg-transparent hover:bg-zv-hover text-zv-muted hover:text-zv-primary text-xs font-medium transition-colors cursor-pointer"
          >
            {t('action.cancel')}
          </button>
          <button
            type="button"
            onClick={handleRestore}
            disabled={isBusy || selectedTargetIndex === null || candidateTurns.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast font-medium text-xs hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 shadow-xs"
          >
            <IconRotateClockwise size={13} className={isBusy ? 'animate-spin' : ''} />
            <span>{t('rewind.action.restore')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
