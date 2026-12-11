import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconX,
  IconRotateClockwise,
  IconDownload,
  IconFileText,
  IconHistory,
} from '@tabler/icons-react';
import {
  sessionCheckpointLedger,
  executeSessionRewind,
  $checkpointsBySession,
  type SessionCheckpoint,
} from '@/core/session/checkpointClient';
import {
  getWorkspaceGatewayPort,
  type IWorkspaceGatewayPort,
} from '@/core/gateway/IWorkspaceGatewayPort';
import {
  packSessionBundle,
  downloadSessionBundleFile,
  type BundlePackInput,
} from '@/core/session/sessionBundleCodec';
import {
  $isRewindModalOpen,
  closeRewindModal,
} from '@/core/workspace/previewOverlayStore';
import { $activeSliceSessionId } from '@/core/session/sessionSliceStore';
import { chatSessionIdStore, chatMessagesStore } from '@/core/gateway/GatewayStores';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export type RewindScope = 'conversation' | 'files' | 'both';

export interface RewindModalProps {
  readonly sessionId?: string;
  readonly isOpen?: boolean;
  readonly onClose?: () => void;
  readonly gatewayPort?: IWorkspaceGatewayPort;
}

export function useWorkspaceGateway(portOverride?: IWorkspaceGatewayPort): IWorkspaceGatewayPort {
  return useMemo(() => portOverride ?? getWorkspaceGatewayPort(), [portOverride]);
}

export const RewindModal: React.FC<RewindModalProps> = ({
  sessionId: propSessionId,
  isOpen: propIsOpen,
  onClose,
  gatewayPort: propGatewayPort,
}) => {
  const t = useTranslator();
  const gateway = useWorkspaceGateway(propGatewayPort);
  const storeIsOpen = useStore($isRewindModalOpen);
  const activeSliceId = useStore($activeSliceSessionId);
  const chatSessionId = useStore(chatSessionIdStore);
  const allCheckpoints = useStore($checkpointsBySession);

  const effectiveSessionId = propSessionId || activeSliceId || chatSessionId || 'default-session';
  const isOpen = propIsOpen !== undefined ? propIsOpen : storeIsOpen;

  const [selectedScope, setSelectedScope] = useState<RewindScope>('both');
  const [selectedCheckpointId, setSelectedCheckpointId] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);

  // Checkpoints for effective session
  const checkpoints: readonly SessionCheckpoint[] = useMemo(() => {
    const listFromLedger = sessionCheckpointLedger.listCheckpoints(effectiveSessionId);
    if (listFromLedger.length > 0) return listFromLedger;
    return allCheckpoints[effectiveSessionId] ?? [];
  }, [effectiveSessionId, allCheckpoints]);

  // Default selection
  useEffect(() => {
    if (checkpoints.length > 0 && (!selectedCheckpointId || !checkpoints.some((c) => c.id === selectedCheckpointId))) {
      setSelectedCheckpointId(checkpoints[0]?.id ?? null);
    }
  }, [checkpoints, selectedCheckpointId]);

  const handleClose = useCallback(() => {
    if (onClose) {
      onClose();
    } else {
      closeRewindModal();
    }
  }, [onClose]);

  // Esc keyboard shortcut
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
    if (!selectedCheckpointId) return;
    const target = checkpoints.find((c) => c.id === selectedCheckpointId);
    if (!target) return;

    setIsBusy(true);
    try {
      if (selectedScope === 'conversation' || selectedScope === 'both') {
        await executeSessionRewind(gateway, {
          sessionId: effectiveSessionId,
          targetRowId: target.turnId || target.id,
          checkpointId: target.id,
        });
      }

      if ((selectedScope === 'files' || selectedScope === 'both') && target.filesModified && target.filesModified.length > 0) {
        for (const filePath of target.filesModified) {
          if (typeof gateway.rollbackWorkspaceFile === 'function') {
            await gateway.rollbackWorkspaceFile(filePath);
          }
        }
      }

      handleClose();
    } catch (error) {
      rendererLogger.error('[RewindModal] Rollback failed:', error);
    } finally {
      setIsBusy(false);
    }
  }, [selectedCheckpointId, checkpoints, selectedScope, gateway, effectiveSessionId, handleClose]);

  const handleExportBundle = useCallback(async () => {
    setIsBusy(true);
    try {
      const messages = chatMessagesStore.get();
      const input: BundlePackInput = {
        sessionId: effectiveSessionId,
        title: `Session ${effectiveSessionId}`,
        workspaceCwd: '',
        model: 'zavorth-default',
        createdAt: checkpoints[checkpoints.length - 1]?.createdAt ?? Date.now(),
        turnCount: checkpoints.length,
        messageCount: messages.length,
        snapshotCount: checkpoints.length,
        messages: messages.map((m) => ({
          id: m.id,
          role: (m.role === 'assistant' || m.role === 'system' ? m.role : 'user') as 'user' | 'assistant' | 'system',
          content: m.content || '',
          createdAt: Date.now(),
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
      rendererLogger.error('[RewindModal] Export bundle failed:', error);
    } finally {
      setIsBusy(false);
    }
  }, [effectiveSessionId, checkpoints]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewind-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
    >
      <div className="modal-surface w-full max-w-xl bg-zv-surface border border-zv-line rounded-xl shadow-zv-xl flex flex-col overflow-hidden max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zv-line bg-zv-raised shrink-0">
          <div className="flex items-center gap-3">
            <div className="size-8 rounded-lg bg-zv-sunken border border-zv-line flex items-center justify-center text-zv-primary">
              <IconHistory size={16} />
            </div>
            <div>
              <h2 id="rewind-modal-title" className="text-sm font-semibold text-zv-primary flex items-center gap-2">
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

        {/* Rollback Scope Selector (Strict 3 scopes union) */}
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
              <div className="text-[10px] text-zv-muted line-clamp-2 mt-1">{t('rewind.scope.chatOnlyDesc')}</div>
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
              <div className="text-[10px] text-zv-muted line-clamp-2 mt-1">{t('rewind.scope.codeOnlyDesc')}</div>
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
              <div className="text-[10px] text-zv-muted line-clamp-2 mt-1">{t('rewind.scope.chatAndCodeDesc')}</div>
            </button>
          </div>
        </div>

        {/* Checkpoint Timeline List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2">
          {checkpoints.length === 0 ? (
            <div className="py-12 text-center text-zv-muted text-xs font-mono">
              {t('rewind.empty')}
            </div>
          ) : (
            checkpoints.map((cp) => {
              const isSelected = cp.id === selectedCheckpointId;
              const filesCount = cp.filesModified?.length ?? 0;
              return (
                <div
                  key={cp.id}
                  onClick={() => setSelectedCheckpointId(cp.id)}
                  className={`p-3 rounded-lg border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-zv-raised border-zv-accent-solid/60 shadow-xs'
                      : 'bg-zv-sunken/60 border-zv-line hover:border-zv-line-subtle hover:bg-zv-sunken'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-zv-primary">
                        {cp.summary || `Turn #${cp.turnIndex}`}
                      </span>
                      <span className="text-[10px] font-mono text-zv-muted">
                        #{cp.turnIndex}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-zv-muted">
                      {new Date(cp.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </div>

                  {filesCount > 0 && (
                    <div className="mt-2 pt-2 border-t border-zv-line flex flex-col gap-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-zv-secondary font-medium">
                        <IconFileText size={12} className="text-zv-muted" />
                        <span>{t('rewind.filesAffected', { count: filesCount })}</span>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-0.5">
                        {cp.filesModified?.map((file) => (
                          <span
                            key={file}
                            className="px-1.5 py-0.5 rounded bg-zv-canvas text-[10px] font-mono text-zv-muted border border-zv-line truncate max-w-xs"
                          >
                            {file}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-zv-line bg-zv-raised shrink-0">
          <button
            type="button"
            onClick={handleExportBundle}
            disabled={isBusy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zv-line bg-zv-sunken hover:bg-zv-hover text-zv-secondary hover:text-zv-primary text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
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
              onClick={handleRestore}
              disabled={isBusy || !selectedCheckpointId || checkpoints.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast font-medium text-xs hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 shadow-xs"
            >
              <IconRotateClockwise size={13} />
              <span>{t('rewind.action.restore')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
