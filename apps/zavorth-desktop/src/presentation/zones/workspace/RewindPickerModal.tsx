import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator, useToast } from '@zavorth/ui';
import {
  IconX,
  IconRotateClockwise,
  IconDownload,
  IconFileText,
  IconHistory,
  IconMessage,
  IconFolder,
  IconLayersSubtract,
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
import {
  packSessionBundle,
  downloadSessionBundleFile,
  type BundlePackInput,
} from '../../../core/session/sessionBundleCodec';
import {
  $isRewindModalOpen,
  closeRewindModal,
} from '../../../core/workspace/previewOverlayStore';
import { getWorkspaceGatewayPort } from '../../../core/gateway/IWorkspaceGatewayPort';
import { rollbackFileChange } from '../../../core/studio/StudioGateway';
import type { WorkspaceMessage, ToolCallExecution } from '../../../core/session/types';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export type RewindScope = 'conversation' | 'files' | 'both';

export interface RewindPickerModalProps {
  readonly sessionId?: string;
  readonly isOpen?: boolean;
  readonly onClose?: () => void;
  readonly anchoredMessageIndex?: number | null;
}

interface FileDiffStat {
  readonly path: string;
  readonly added: number;
  readonly removed: number;
}

interface RawFileStatEntry {
  readonly path?: unknown;
  readonly filePath?: unknown;
  readonly added?: unknown;
  readonly removed?: unknown;
  readonly additions?: unknown;
  readonly deletions?: unknown;
}

interface CheckpointWithDiffStats extends SessionCheckpoint {
  readonly fileStats?:
    | readonly RawFileStatEntry[]
    | Readonly<Record<string, RawFileStatEntry>>;
}

interface RewindTargetTurn {
  readonly index: number;
  readonly messageId: string;
  readonly label: string;
  readonly timestamp: number;
  readonly role: 'user' | 'assistant';
  readonly fileStats: readonly FileDiffStat[];
}

function toFiniteNonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : 0;
}

function countDiffLines(diffText: string): { readonly added: number; readonly removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) continue;
    if (line.startsWith('+')) added += 1;
    else if (line.startsWith('-')) removed += 1;
  }
  return { added, removed };
}

function extractDiffStatsFromToolCall(tc: ToolCallExecution): FileDiffStat | null {
  const rawArgs = tc.args;
  if (!rawArgs || typeof rawArgs !== 'object') return null;
  const pathVal =
    typeof rawArgs.path === 'string'
      ? rawArgs.path
      : typeof rawArgs.file === 'string'
      ? rawArgs.file
      : typeof rawArgs.filePath === 'string'
      ? rawArgs.filePath
      : undefined;
  if (!pathVal || !pathVal.trim()) return null;

  const cleanPath = pathVal.trim();
  const explicitAdded = toFiniteNonNegativeInt(rawArgs.added ?? rawArgs.additions);
  const explicitRemoved = toFiniteNonNegativeInt(rawArgs.removed ?? rawArgs.deletions);
  if (explicitAdded > 0 || explicitRemoved > 0) {
    return { path: cleanPath, added: explicitAdded, removed: explicitRemoved };
  }

  if (typeof rawArgs.diff === 'string' && rawArgs.diff.trim().length > 0) {
    const counts = countDiffLines(rawArgs.diff);
    return { path: cleanPath, added: counts.added, removed: counts.removed };
  }

  const oldText = typeof rawArgs.oldText === 'string' ? rawArgs.oldText : typeof rawArgs.old_str === 'string' ? rawArgs.old_str : undefined;
  const newText = typeof rawArgs.newText === 'string' ? rawArgs.newText : typeof rawArgs.new_str === 'string' ? rawArgs.new_str : undefined;
  if (oldText !== undefined || newText !== undefined) {
    const removed = oldText ? oldText.split('\n').length : 0;
    const added = newText ? newText.split('\n').length : 0;
    return { path: cleanPath, added, removed };
  }

  if (typeof rawArgs.content === 'string' && rawArgs.content.length > 0) {
    return { path: cleanPath, added: rawArgs.content.split('\n').length, removed: 0 };
  }

  return null;
}

function normalizeCheckpointFileStats(cp: CheckpointWithDiffStats): readonly FileDiffStat[] {
  if (!cp.fileStats) return [];
  const results: FileDiffStat[] = [];
  if (Array.isArray(cp.fileStats)) {
    for (const entry of cp.fileStats) {
      if (!entry || typeof entry !== 'object') continue;
      const p = typeof entry.filePath === 'string' ? entry.filePath : typeof entry.path === 'string' ? entry.path : '';
      if (!p.trim()) continue;
      results.push({
        path: p.trim(),
        added: toFiniteNonNegativeInt(entry.added ?? entry.additions),
        removed: toFiniteNonNegativeInt(entry.removed ?? entry.deletions),
      });
    }
  } else if (typeof cp.fileStats === 'object') {
    for (const [key, entry] of Object.entries(cp.fileStats as Readonly<Record<string, RawFileStatEntry>>)) {
      if (!key.trim() || !entry || typeof entry !== 'object') continue;
      results.push({
        path: key.trim(),
        added: toFiniteNonNegativeInt(entry.added ?? entry.additions),
        removed: toFiniteNonNegativeInt(entry.removed ?? entry.deletions),
      });
    }
  }
  return results;
}

function mergeFileStats(lists: readonly (readonly FileDiffStat[])[]): readonly FileDiffStat[] {
  const byPath = new Map<string, { added: number; removed: number }>();
  for (const list of lists) {
    for (const item of list) {
      const existing = byPath.get(item.path);
      if (existing) {
        existing.added += item.added;
        existing.removed += item.removed;
      } else {
        byPath.set(item.path, { added: item.added, removed: item.removed });
      }
    }
  }
  return Array.from(byPath.entries()).map(([path, counts]) => ({
    path,
    added: counts.added,
    removed: counts.removed,
  }));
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
  const [confirmPending, setConfirmPending] = useState(false);
  const [skipNextConfirm, setSkipNextConfirm] = useState(false);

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

  const storeIsOpen = useStore($isRewindModalOpen);
  const isOpen = Boolean(propIsOpen) || internalIsOpen || storeIsOpen;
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

  // Build candidate checkpoints / user turns for rollback with per-file diff stats
  const candidateTurns: readonly RewindTargetTurn[] = useMemo(() => {
    const turns: RewindTargetTurn[] = [];
    let checkpoints: readonly CheckpointWithDiffStats[] = [];
    try {
      checkpoints = sessionCheckpointLedger.listCheckpoints(
        effectiveSessionId,
      ) as readonly CheckpointWithDiffStats[];
    } catch (err) {
      rendererLogger.warn('[RewindPickerModal] Checkpoint ledger read skipped:', err);
    }

    const userIndices: number[] = [];
    messages.forEach((msg, idx) => {
      if (msg.role === 'user') userIndices.push(idx);
    });

    userIndices.forEach((userIdx, pos) => {
      const msg = messages[userIdx];
      if (!msg) return;
      const nextUserIdx = userIndices[pos + 1] ?? messages.length;
      const toolStats: FileDiffStat[] = [];

      for (let m = userIdx; m < nextUserIdx; m += 1) {
        const turnMsg = messages[m];
        if (!turnMsg?.toolCalls) continue;
        for (const tc of turnMsg.toolCalls) {
          const stat = extractDiffStatsFromToolCall(tc);
          if (stat) toolStats.push(stat);
        }
      }

      const matchingCp = checkpoints.find(
        (cp) => cp.messageIds.includes(msg.id) || cp.turnIndex === userIdx,
      );
      const cpStats = matchingCp ? normalizeCheckpointFileStats(matchingCp) : [];
      const mergedStats = mergeFileStats([cpStats, toolStats]);

      const preview = msg.content.trim().slice(0, 60) || `Turn #${turns.length + 1}`;
      turns.push({
        index: userIdx,
        messageId: msg.id,
        label: preview,
        timestamp: msg.timestamp,
        role: 'user',
        fileStats: mergedStats,
      });
    });

    return turns;
  }, [messages, effectiveSessionId]);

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
      rendererLogger.warn('[RewindPickerModal] Checkpoint ledger scan error:', err);
      return filesFromMsgs;
    }
  }, [selectedTargetIndex, messages, effectiveSessionId]);

  const handleClose = useCallback(() => {
    setInternalIsOpen(false);
    setInternalAnchoredIndex(null);
    closeRewindModal();
    onClose?.();
  }, [onClose]);

  const handleExportBundle = useCallback(async () => {
    setIsBusy(true);
    try {
      const checkpoints = sessionCheckpointLedger.listCheckpoints(effectiveSessionId);
      const input: BundlePackInput = {
        sessionId: effectiveSessionId,
        title: currentSession?.title || `Session ${effectiveSessionId}`,
        workspaceCwd: '',
        model: 'zavorth-default',
        createdAt: currentSession?.createdAt ?? checkpoints[checkpoints.length - 1]?.createdAt ?? Date.now(),
        turnCount: candidateTurns.length,
        messageCount: messages.length,
        snapshotCount: checkpoints.length,
        messages: messages.map((m) => ({
          id: m.id,
          role: (m.role === 'assistant' || m.role === 'system' ? m.role : 'user') as 'user' | 'assistant' | 'system',
          content: m.content || '',
          createdAt: m.timestamp ?? Date.now(),
        })),
        checkpoints: checkpoints.map((cp) => ({
          id: cp.id,
          sessionId: cp.sessionId,
          turnIndex: cp.turnIndex,
          turnId: cp.turnId,
          createdAt: cp.createdAt,
          summary: cp.summary || `Turn #${cp.turnIndex}`,
          messageIds: [...cp.messageIds],
          filesModified: cp.filesModified ? [...cp.filesModified] : undefined,
        })),
      };

      const packed = await packSessionBundle(input);
      downloadSessionBundleFile(packed);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      rendererLogger.error('[RewindPickerModal] Export bundle failed:', error);
      toast.error(errorMsg);
    } finally {
      setIsBusy(false);
    }
  }, [effectiveSessionId, currentSession, candidateTurns.length, messages, toast]);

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

  const executeRestore = useCallback(async () => {
    if (!currentSession || selectedTargetIndex === null) return;

    if (skipNextConfirm && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('zavorth:skip-rewind-confirm', 'true');
      } catch (error) { rendererLogger.debug('ignore storage errors', error); }
    }
    setConfirmPending(false);
    setIsBusy(true);
    try {
      // 1. Rollback files if requested
      if (selectedScope === 'files' || selectedScope === 'both') {
        for (const filePath of touchedFiles) {
          try {
            await rollbackFileChange(filePath);
          } catch (fileErr) {
            rendererLogger.error(`[RewindPickerModal] Failed to rollback file ${filePath}:`, fileErr);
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
          rendererLogger.warn('[RewindPickerModal] Checkpoint ledger update skipped:', cpErr);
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
          rendererLogger.warn('[RewindPickerModal] Gateway rewind notification skipped:', gwErr);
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
      rendererLogger.error('[RewindPickerModal] Restore error:', error);
      toast.error(errorMsg);
    } finally {
      setIsBusy(false);
    }
  }, [
    currentSession,
    selectedTargetIndex,
    selectedScope,
    skipNextConfirm,
    touchedFiles,
    t,
    toast,
    handleClose,
  ]);

  const handleRestore = useCallback(() => {
    if (!currentSession || selectedTargetIndex === null) return;
    let shouldSkip = false;
    try {
      shouldSkip =
        typeof localStorage !== 'undefined' &&
        localStorage.getItem('zavorth:skip-rewind-confirm') === 'true';
    } catch {
      shouldSkip = false;
    }
    if (shouldSkip) {
      void executeRestore();
      return;
    }
    setConfirmPending(true);
  }, [currentSession, selectedTargetIndex, executeRestore]);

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
      <div className="zv-popover-enter w-full max-w-[600px] bg-zv-surface border border-zv-line rounded-2xl shadow-zv-xl flex flex-col overflow-hidden max-h-[85vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-zv-line bg-zv-raised/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-xl bg-zv-accent-soft/60 text-zv-accent flex items-center justify-center shrink-0">
              <IconHistory size={18} stroke={1.75} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 id="rewind-picker-title" className="text-[14px] font-semibold text-zv-primary truncate">
                  {t('rewind.title')}
                </h2>
                <span
                  title={t('rewind.shortcutHint')}
                  className="px-1.5 py-0.5 rounded-md bg-zv-sunken text-[10px] font-medium text-zv-muted border border-zv-line shrink-0"
                >
                  Esc x2
                </span>
              </div>
              <p className="text-[12px] text-zv-muted mt-0.5 truncate">{t('rewind.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="size-7 rounded-lg flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
            aria-label={t('action.cancel')}
          >
            <IconX size={15} />
          </button>
        </div>

        {/* Scope Selector: Modern Segmented Control + full un-truncated helper caption */}
        <div className="px-5 pt-3.5 pb-3 border-b border-zv-line bg-zv-canvas/40 shrink-0 flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zv-sunken border border-zv-line">
            <button
              type="button"
              onClick={() => setSelectedScope('conversation')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[12px] transition-all cursor-pointer ${
                selectedScope === 'conversation'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs border border-zv-line'
                  : 'text-zv-muted hover:text-zv-primary font-medium border border-transparent'
              }`}
            >
              <IconMessage size={13} stroke={1.7} />
              <span className="truncate">{t('rewind.scope.chatOnly')}</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedScope('files')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[12px] transition-all cursor-pointer ${
                selectedScope === 'files'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs border border-zv-line'
                  : 'text-zv-muted hover:text-zv-primary font-medium border border-transparent'
              }`}
            >
              <IconFolder size={13} stroke={1.7} />
              <span className="truncate">{t('rewind.scope.codeOnly')}</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedScope('both')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[12px] transition-all cursor-pointer ${
                selectedScope === 'both'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs border border-zv-line'
                  : 'text-zv-muted hover:text-zv-primary font-medium border border-transparent'
              }`}
            >
              <IconLayersSubtract size={13} stroke={1.7} />
              <span className="truncate">{t('rewind.scope.chatAndCode')}</span>
            </button>
          </div>
          <p className="text-[11.5px] text-zv-muted px-0.5">
            {selectedScope === 'conversation'
              ? t('rewind.scope.chatOnlyDesc')
              : selectedScope === 'files'
                ? t('rewind.scope.codeOnlyDesc')
                : t('rewind.scope.chatAndCodeDesc')}
          </p>
        </div>

        {/* Turn Checkpoint List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3.5 space-y-2">
          {candidateTurns.length === 0 ? (
            <div className="py-10 text-center text-zv-muted text-xs">
              {t('rewind.empty')}
            </div>
          ) : (
            candidateTurns.map((turn) => {
              const isSelected = turn.index === selectedTargetIndex;
              return (
                <div
                  key={turn.messageId}
                  onClick={() => setSelectedTargetIndex(turn.index)}
                  className={`px-3.5 py-2.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-zv-raised border-zv-accent-solid/60 shadow-xs ring-1 ring-zv-accent-solid/20'
                      : 'bg-zv-sunken/50 border-zv-line hover:border-zv-line-subtle hover:bg-zv-sunken'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`size-2 rounded-full shrink-0 ${
                          isSelected ? 'bg-zv-accent-solid' : 'bg-zv-line'
                        }`}
                      />
                      <span className="text-[12.5px] font-medium text-zv-primary truncate">
                        {turn.label}
                      </span>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-zv-canvas text-zv-muted border border-zv-line tabular-nums shrink-0">
                        #{turn.index + 1}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {turn.fileStats.length > 0 && (() => {
                        const totalAdded = turn.fileStats.reduce((sum, s) => sum + s.added, 0);
                        const totalRemoved = turn.fileStats.reduce((sum, s) => sum + s.removed, 0);
                        if (totalAdded === 0 && totalRemoved === 0) return null;
                        return (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-mono tabular-nums"
                            data-testid="rewind-turn-diff-total"
                          >
                            {totalAdded > 0 && (
                              <span className="px-1 py-0.5 rounded bg-zv-success-soft/35 text-zv-success">
                                +{totalAdded}
                              </span>
                            )}
                            {totalRemoved > 0 && (
                              <span className="px-1 py-0.5 rounded bg-zv-danger-soft/35 text-zv-danger">
                                -{totalRemoved}
                              </span>
                            )}
                          </span>
                        );
                      })()}
                      <span className="text-[11px] tabular-nums text-zv-muted">
                        {new Date(turn.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                  {turn.fileStats.length > 0 && (
                    <div
                      className="mt-2 pl-4 flex flex-wrap gap-1.5"
                      data-testid="rewind-turn-file-stats"
                    >
                      {turn.fileStats.map((stat) => {
                        const baseName = stat.path.split(/[/\\]/).pop() || stat.path;
                        return (
                          <span
                            key={stat.path}
                            title={stat.path}
                            className="inline-flex items-center gap-1 rounded-md bg-zv-canvas px-1.5 py-0.5 text-[10px] font-mono tabular-nums border border-zv-line"
                          >
                            <span className="text-zv-secondary truncate max-w-[140px]">
                              {baseName}
                            </span>
                            {stat.added > 0 && (
                              <span className="text-zv-success">+{stat.added}</span>
                            )}
                            {stat.removed > 0 && (
                              <span className="text-zv-danger">-{stat.removed}</span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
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
                    className="px-1.5 py-0.5 rounded-md bg-zv-canvas text-[10px] font-mono text-zv-muted border border-zv-line truncate max-w-xs"
                    title={file}
                  >
                    {file}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Seamless Single Footer (transitions smoothly into inline confirmation without duplicate Cancel buttons) */}
        {confirmPending ? (
          <div
            data-testid="rewind-confirm-panel"
            className="px-5 py-3.5 border-t border-zv-line bg-zv-raised/90 flex flex-wrap items-center justify-between gap-3 shrink-0"
          >
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-semibold text-zv-primary">
                {t('rewind.confirm.title')}
              </div>
              <div className="text-[11px] text-zv-muted mt-0.5">
                {t('rewind.confirm.body')}
              </div>
              <label className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] text-zv-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="rewind-skip-confirm-checkbox"
                  checked={skipNextConfirm}
                  onChange={(e) => setSkipNextConfirm(e.target.checked)}
                  className="accent-zv-primary cursor-pointer"
                />
                <span>{t('rewind.confirm.skipNext')}</span>
              </label>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="rewind-confirm-cancel-btn"
                onClick={() => setConfirmPending(false)}
                className="px-3 py-1.5 rounded-lg border border-zv-line bg-zv-canvas text-xs font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                {t('action.cancel')}
              </button>
              <button
                type="button"
                data-testid="rewind-confirm-proceed-btn"
                disabled={isBusy}
                onClick={() => void executeRestore()}
                className="px-3.5 py-1.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 shadow-xs"
              >
                {t('rewind.confirm.proceed')}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-t border-zv-line bg-zv-raised/70 shrink-0">
            <button
              type="button"
              onClick={handleExportBundle}
              disabled={isBusy}
              data-testid="rewind-export-bundle-btn"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zv-line bg-zv-canvas hover:bg-zv-hover text-zv-secondary hover:text-zv-primary text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              <IconDownload size={13} />
              <span>{t('rewind.action.exportBundle')}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-3 py-1.5 rounded-lg border border-zv-line bg-transparent hover:bg-zv-hover text-zv-muted hover:text-zv-primary text-xs font-medium transition-colors cursor-pointer"
              >
                {t('action.cancel')}
              </button>
              <button
                type="button"
                data-testid="rewind-restore-btn"
                onClick={handleRestore}
                disabled={isBusy || selectedTargetIndex === null || candidateTurns.length === 0}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast font-medium text-xs hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 shadow-xs"
              >
                <IconRotateClockwise size={13} className={isBusy ? 'animate-spin' : ''} />
                <span>{t('rewind.action.restore')}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
