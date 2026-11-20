import React, { useState, useEffect, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconGitBranch,
  IconPlus,
  IconTrash,
  IconX,
  IconCheck,
  IconFolder,
} from '@tabler/icons-react';
import {
  $worktreesByCwd,
  $activeCwdByPanel,
  refreshWorktrees,
  createWorktree,
  removeWorktree,
  setActiveCwdForPanel,
  type WorkspaceGitWorktreeInfo,
} from '@/core/workspace/codingStatusStore';
import {
  $isWorktreeDialogOpen,
  closeWorktreeDialog,
} from '@/core/workspace/previewOverlayStore';

export interface WorktreeDialogProps {
  readonly cwd?: string;
  readonly panelId?: string;
  readonly isOpen?: boolean;
  readonly onClose?: () => void;
}

export const WorktreeDialog: React.FC<WorktreeDialogProps> = ({
  cwd: propCwd,
  panelId = 'studio-preview',
  isOpen: propIsOpen,
  onClose,
}) => {
  const t = useTranslator();
  const storeIsOpen = useStore($isWorktreeDialogOpen);
  const worktreesMap = useStore($worktreesByCwd);
  const activeCwds = useStore($activeCwdByPanel);

  const isOpen = propIsOpen !== undefined ? propIsOpen : storeIsOpen;
  const currentPanelCwd = activeCwds[panelId];
  const effectiveCwd = (propCwd || currentPanelCwd || '').trim();

  const [branchInput, setBranchInput] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const worktrees: readonly WorkspaceGitWorktreeInfo[] = worktreesMap[effectiveCwd] ?? [];

  // Refresh worktrees when dialog opens
  useEffect(() => {
    if (isOpen && effectiveCwd) {
      void refreshWorktrees(effectiveCwd);
    }
  }, [isOpen, effectiveCwd]);

  const handleClose = useCallback(() => {
    setBranchInput('');
    setErrorMessage(null);
    if (onClose) {
      onClose();
    } else {
      closeWorktreeDialog();
    }
  }, [onClose]);

  // Escape key handler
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

  const handleCreate = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const branch = branchInput.trim();
    if (!branch || !effectiveCwd || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const created = await createWorktree(effectiveCwd, branch);
      if (created) {
        setBranchInput('');
        setActiveCwdForPanel(panelId, created.path);
      } else {
        setErrorMessage('Failed to create worktree. Ensure git branch does not already exist.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unknown error creating worktree');
    } finally {
      setIsSubmitting(false);
    }
  }, [branchInput, effectiveCwd, isSubmitting, panelId]);

  const handleRemove = useCallback(async (worktreePath: string) => {
    if (!effectiveCwd || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const success = await removeWorktree(effectiveCwd, worktreePath);
      if (!success) {
        setErrorMessage('Failed to remove worktree.');
      } else if (currentPanelCwd === worktreePath) {
        setActiveCwdForPanel(panelId, effectiveCwd);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to remove worktree');
    } finally {
      setIsSubmitting(false);
    }
  }, [effectiveCwd, isSubmitting, currentPanelCwd, panelId]);

  const handleSelectWorktree = useCallback((worktreePath: string) => {
    setActiveCwdForPanel(panelId, worktreePath);
  }, [panelId]);

  if (!isOpen) {
    return null;
  }

  const extraWorktrees = worktrees.filter((w) => !w.isMain);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="worktree-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
    >
      <div className="modal-surface w-full max-w-lg bg-zv-surface border border-zv-line rounded-xl shadow-zv-xl flex flex-col overflow-hidden max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zv-line bg-zv-raised shrink-0">
          <div className="flex items-center gap-3">
            <div className="size-8 rounded-lg bg-zv-sunken border border-zv-line flex items-center justify-center text-zv-primary">
              <IconGitBranch size={16} />
            </div>
            <div>
              <h2 id="worktree-dialog-title" className="text-sm font-semibold text-zv-primary">
                {t('worktree.title')}
              </h2>
              <p className="text-xs font-mono text-zv-muted truncate max-w-sm mt-0.5">
                {t('worktree.activeCwd', { path: effectiveCwd || '.' })}
              </p>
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

        {/* Create Worktree Form */}
        <form onSubmit={handleCreate} className="p-4 border-b border-zv-line bg-zv-canvas/50 shrink-0">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={branchInput}
              onChange={(e) => setBranchInput(e.target.value)}
              placeholder={t('worktree.branchPlaceholder')}
              className="flex-1 px-3 py-1.5 rounded-lg bg-zv-sunken border border-zv-line text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none focus:border-zv-primary"
              disabled={isSubmitting}
            />
            <button
              type="submit"
              disabled={!branchInput.trim() || isSubmitting}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-40 shrink-0 shadow-xs"
            >
              <IconPlus size={13} />
              <span>{t('worktree.create')}</span>
            </button>
          </div>
          {errorMessage && (
            <p className="text-[11px] text-zv-danger mt-2 font-mono">{errorMessage}</p>
          )}
        </form>

        {/* Worktrees List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2">
          {worktrees.length === 0 || extraWorktrees.length === 0 ? (
            <div className="py-8 text-center text-zv-muted text-xs font-mono">
              {t('worktree.empty')}
            </div>
          ) : null}

          {worktrees.map((wt) => {
            const isSelected = currentPanelCwd ? currentPanelCwd === wt.path : wt.isMain;
            return (
              <div
                key={wt.path}
                className={`p-3 rounded-lg border transition-all flex items-center justify-between gap-3 ${
                  isSelected
                    ? 'bg-zv-raised border-zv-accent-solid/50 shadow-xs'
                    : 'bg-zv-sunken/60 border-zv-line hover:border-zv-line-subtle'
                }`}
              >
                <div
                  className="flex-1 min-w-0 cursor-pointer"
                  onClick={() => handleSelectWorktree(wt.path)}
                >
                  <div className="flex items-center gap-2">
                    <IconFolder size={14} className="text-zv-muted shrink-0" />
                    <span className="text-xs font-semibold text-zv-primary truncate font-mono">
                      {wt.branch || '(detached)'}
                    </span>
                    {wt.isMain && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zv-canvas text-zv-muted border border-zv-line">
                        main
                      </span>
                    )}
                    {isSelected && (
                      <span className="flex items-center gap-1 text-[10px] font-medium text-zv-success">
                        <IconCheck size={11} />
                        <span>{t('common.active')}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] font-mono text-zv-muted truncate mt-1">
                    {wt.path}
                  </p>
                </div>

                {!wt.isMain && (
                  <button
                    type="button"
                    onClick={() => handleRemove(wt.path)}
                    disabled={isSubmitting}
                    className="p-1.5 rounded-md text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer shrink-0 disabled:opacity-40"
                    title={t('worktree.discard')}
                  >
                    <IconTrash size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-3 border-t border-zv-line bg-zv-raised shrink-0">
          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-1.5 rounded-lg border border-zv-line bg-zv-sunken hover:bg-zv-hover text-zv-secondary hover:text-zv-primary text-xs font-medium transition-colors cursor-pointer"
          >
            {t('action.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
};
