import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconGitBranch,
  IconChevronDown,
  IconChevronRight,
  IconChevronUp,
  IconRefresh,
  IconCheck,
  IconPlus,
  IconMinus,
  IconRotateClockwise,
  IconSend,
  IconAlertCircle,
  IconX,
} from '@tabler/icons-react';
import {
  workspaceDiffStore,
  isLoadingDiffStore,
  loadWorkspaceDiff,
} from '@/core/workspace/WorkspaceFilesBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { FileTypeIcon } from './FileTypeIcon';
import { useToast, useTranslator, type MessageKey } from '@zavorth/ui';
import type { WorkspaceDiffItem, WorkspaceDiffHunk } from '../../../../electron/bridge/IpcContracts';

type SafeKey = MessageKey | (string & Record<never, never>);

function tSafe(
  t: (key: MessageKey, values?: Record<string, string | number>) => string,
  key: SafeKey,
  values?: Record<string, string | number>,
  fallback?: string,
): string {
  try {
    const res = (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
    if (!res || (res === key && fallback)) {
      return fallback ?? String(key);
    }
    return res;
  } catch {
    return fallback || (key as string);
  }
}

export const DIFF_CHUNK_SIZE = 100;

interface ChunkedHunksProps {
  readonly hunks: readonly WorkspaceDiffHunk[];
}

export const ChunkedHunks: React.FC<ChunkedHunksProps> = ({ hunks }) => {
  const chunks = useMemo(() => {
    const result: WorkspaceDiffHunk[][] = [];
    for (let i = 0; i < hunks.length; i += DIFF_CHUNK_SIZE) {
      result.push(hunks.slice(i, i + DIFF_CHUNK_SIZE));
    }
    return result;
  }, [hunks]);

  return (
    <div className="border-t border-zv-line font-mono text-[11.5px] leading-[19px] select-text">
      {chunks.map((chunk, chunkIdx) => (
        <div
          key={chunkIdx}
          data-testid="diff-chunk"
          style={{
            contentVisibility: 'auto',
            containIntrinsicSize: '1px 1900px',
          }}
          className="divide-y divide-zv-line/30"
        >
          {chunk.map((hunk, index) => {
            const isAdd = hunk.type === 'add';
            const isDel = hunk.type === 'del';
            const lineNum = chunkIdx * DIFF_CHUNK_SIZE + index;

            return (
              <div
                key={lineNum}
                className={`flex items-stretch min-w-full ${
                  isAdd
                    ? 'bg-zv-success-soft border-l-2 border-zv-line-success'
                    : isDel
                    ? 'bg-zv-danger-soft border-l-2 border-zv-line-danger'
                    : 'hover:bg-zv-hover'
                }`}
              >
                {/* Line Number Gutter */}
                <div
                  className={`w-10 shrink-0 select-none text-right pr-2 font-mono text-[10.5px] ${
                    isAdd
                      ? 'text-zv-success/80 bg-zv-success-solid/40'
                      : isDel
                      ? 'text-zv-danger/80 bg-zv-danger-solid/40'
                      : 'text-zv-disabled bg-zv-code'
                  }`}
                >
                  {isAdd ? hunk.newLine : isDel ? hunk.oldLine : hunk.newLine}
                </div>

                {/* Diff Symbol (+/-) */}
                <div
                  className={`w-4 shrink-0 select-none text-center font-mono text-[11px] font-bold ${
                    isAdd ? 'text-zv-success' : isDel ? 'text-zv-danger' : 'text-transparent'
                  }`}
                >
                  {isAdd ? '+' : isDel ? '-' : ' '}
                </div>

                {/* Code Line Content */}
                <div
                  className={`flex-1 px-2 whitespace-pre overflow-x-auto font-mono text-[11.5px] ${
                    isAdd ? 'text-zv-success' : isDel ? 'text-zv-danger' : 'text-zv-secondary'
                  }`}
                >
                  {hunk.content || ' '}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

interface FileDiffCardProps {
  readonly diffItem: WorkspaceDiffItem;
  readonly isCollapsed: boolean;
  readonly isRevertArmed: boolean;
  readonly onToggle: () => void;
  readonly onStage: (file: string) => void;
  readonly onUnstage: (file: string) => void;
  readonly onArmRevert: (file: string) => void;
  readonly onConfirmRevert: (file: string) => void;
  readonly onCancelRevert: () => void;
}

const FileDiffCard: React.FC<FileDiffCardProps> = ({
  diffItem,
  isCollapsed,
  isRevertArmed,
  onToggle,
  onStage,
  onUnstage,
  onArmRevert,
  onConfirmRevert,
  onCancelRevert,
}) => {
  const t = useTranslator();
  const ext = (diffItem.file.split('.').pop() || '').toLowerCase();

  return (
    <div className="border border-zv-line rounded-md overflow-hidden bg-zv-canvas">
      {/* File Card Header */}
      <div
        onClick={onToggle}
        className="px-3 py-1.5 bg-zv-canvas flex items-center justify-between text-[11.5px] cursor-pointer hover:bg-zv-hover transition-colors select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-zv-muted">
            {isCollapsed ? <IconChevronRight size={13} /> : <IconChevronDown size={13} />}
          </span>
          <FileTypeIcon extension={ext} size={13} />
          <span className="font-mono text-zv-primary truncate font-medium">{diffItem.file}</span>
        </div>

        {/* Actions & Additions / Deletions Stats Badge */}
        <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
          <div className="flex items-center gap-1">
            <span className="text-zv-success">+{diffItem.additions}</span>
            <span className="text-zv-danger">-{diffItem.deletions}</span>
          </div>

          <div className="flex items-center gap-1 border-l border-zv-line pl-1.5 ml-1" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => onStage(diffItem.file)}
              className="px-1.5 py-0.5 rounded text-[10px] bg-zv-sunken hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
              title={tSafe(t, 'changes.stage', undefined, 'Stage')}
            >
              <IconPlus size={11} className="inline mr-0.5" />
              <span>{tSafe(t, 'changes.stage', undefined, 'Stage')}</span>
            </button>

            <button
              type="button"
              onClick={() => onUnstage(diffItem.file)}
              className="px-1.5 py-0.5 rounded text-[10px] bg-zv-sunken hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
              title={tSafe(t, 'changes.unstage', undefined, 'Unstage')}
            >
              <IconMinus size={11} className="inline mr-0.5" />
              <span>{tSafe(t, 'changes.unstage', undefined, 'Unstage')}</span>
            </button>

            {isRevertArmed ? (
              <div className="flex items-center gap-1" data-testid="revert-confirm-group">
                <button
                  type="button"
                  onClick={() => onConfirmRevert(diffItem.file)}
                  data-testid="confirm-revert-file-btn"
                  className="px-1.5 py-0.5 rounded text-[10px] font-sans font-medium bg-zv-danger-soft text-zv-danger border border-zv-line-danger hover:bg-zv-danger-solid hover:text-zv-danger-contrast transition-colors cursor-pointer"
                  title={tSafe(t, 'changes.confirmRevert', undefined, 'Confirm?')}
                >
                  {tSafe(t, 'changes.confirmRevert', undefined, 'Confirm?')}
                </button>
                <button
                  type="button"
                  onClick={onCancelRevert}
                  data-testid="cancel-revert-file-btn"
                  className="p-0.5 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  title={t('action.cancel')}
                  aria-label={t('action.cancel')}
                >
                  <IconX size={11} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onArmRevert(diffItem.file)}
                data-testid="revert-file-btn"
                className="p-1 rounded text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
                title={tSafe(t, 'changes.revert', undefined, 'Revert')}
                aria-label={tSafe(t, 'changes.revert', undefined, 'Revert')}
              >
                <IconRotateClockwise size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* File Diff Hunks Content with content-visibility chunking */}
      {!isCollapsed && <ChunkedHunks hunks={diffItem.hunks} />}
    </div>
  );
};

export const ChangesPane: React.FC = () => {
  const t = useTranslator();
  const toast = useToast();
  const diffState = useStore(workspaceDiffStore);
  const isLoading = useStore(isLoadingDiffStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});
  const [commitMessage, setCommitMessage] = useState('');
  const [isCommitting, setIsCommitting] = useState(false);
  const [armedRevertFile, setArmedRevertFile] = useState<string | null>(null);
  const revertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearArmedRevert = useCallback(() => {
    if (revertTimerRef.current) {
      clearTimeout(revertTimerRef.current);
      revertTimerRef.current = null;
    }
    setArmedRevertFile(null);
  }, []);

  const handleArmRevert = useCallback((file: string) => {
    if (revertTimerRef.current) {
      clearTimeout(revertTimerRef.current);
    }
    setArmedRevertFile(file);
    revertTimerRef.current = setTimeout(() => {
      revertTimerRef.current = null;
      setArmedRevertFile(null);
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (revertTimerRef.current) {
        clearTimeout(revertTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    loadWorkspaceDiff(activeWorkspace.path || undefined);
  }, [activeWorkspace.path]);

  // Auto-collapse when files > 25 or file hunks > 400
  useEffect(() => {
    if (!diffState?.files) return;
    const initialCollapsed: Record<string, boolean> = {};
    const shouldCollapseAll = diffState.files.length > 25;

    for (const f of diffState.files) {
      if (shouldCollapseAll || f.hunks.length > 400) {
        initialCollapsed[f.file] = true;
      }
    }
    if (Object.keys(initialCollapsed).length > 0) {
      setCollapsedFiles((prev) => ({ ...initialCollapsed, ...prev }));
    }
  }, [diffState]);

  const handleRefresh = () => {
    loadWorkspaceDiff(activeWorkspace.path || undefined);
  };

  const allCollapsed =
    diffState && diffState.files.length > 0
      ? diffState.files.every((f) => collapsedFiles[f.file])
      : false;

  const toggleAll = () => {
    if (!diffState) return;
    const newState: Record<string, boolean> = {};
    const nextVal = !allCollapsed;
    for (const f of diffState.files) {
      newState[f.file] = nextVal;
    }
    setCollapsedFiles(newState);
  };

  const toggleFile = (file: string) => {
    setCollapsedFiles((prev) => ({
      ...prev,
      [file]: !prev[file],
    }));
  };

  const handleStage = async (file: string) => {
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'stage',
        cwd: activeWorkspace.path || undefined,
        filePath: file,
      });
      if (res.ok) {
        handleRefresh();
      } else {
        toast.error(res.error || 'Failed to stage file');
      }
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleUnstage = async (file: string) => {
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'unstage',
        cwd: activeWorkspace.path || undefined,
        filePath: file,
      });
      if (res.ok) {
        handleRefresh();
      } else {
        toast.error(res.error || 'Failed to unstage file');
      }
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleRevert = async (file: string) => {
    clearArmedRevert();
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'revert',
        cwd: activeWorkspace.path || undefined,
        filePath: file,
      });
      if (res.ok) {
        handleRefresh();
        toast.success(`Reverted ${file}`);
      } else {
        toast.error(res.error || 'Failed to revert file');
      }
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleCommit = async () => {
    if (!commitMessage.trim()) return;
    setIsCommitting(true);
    try {
      const res = await desktopBridge.workspaceGitOp({
        op: 'commit',
        cwd: activeWorkspace.path || undefined,
        message: commitMessage.trim(),
        scope: 'staged',
      });
      if (res.ok) {
        setCommitMessage('');
        handleRefresh();
        toast.success(`Committed: ${res.commitSha?.slice(0, 7) || 'ok'}`);
      } else {
        toast.error(res.error || 'Commit failed');
      }
    } catch (err) {
      toast.error(String(err));
    } finally {
      setIsCommitting(false);
    }
  };

  const totalDiffLines = diffState?.files.reduce((sum, f) => sum + f.hunks.length, 0) ?? 0;
  const isLargeDiff = totalDiffLines > 400 || (diffState?.files.length ?? 0) > 25;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-zv-canvas overflow-hidden select-none">
      {/* Top Status & Controls Header */}
      <div className="h-8 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-[11px] shrink-0">
        {/* Left: main -> working tree  3 files +4 -2 */}
        <div className="flex items-center gap-2 truncate">
          <div className="flex items-center gap-1 text-zv-secondary font-medium">
            <IconGitBranch size={13} className="text-zv-accent" />
            <span>{diffState?.branch || 'main'}</span>
          </div>
          <span className="text-zv-disabled">→</span>
          <span className="text-zv-secondary">{t('workspace.changes.workingTree')}</span>

          <span className="text-zv-disabled mx-0.5">·</span>
          <span className="text-zv-muted">{diffState?.files.length ?? 0} files</span>

          <div className="flex items-center gap-1 ml-1 font-mono font-medium">
            <span className="text-zv-success">+{diffState?.totalAdditions ?? 0}</span>
            <span className="text-zv-danger">-{diffState?.totalDeletions ?? 0}</span>
          </div>
        </div>

        {/* Right: Collapse/Expand All & Refresh */}
        <div className="flex items-center gap-1 text-zv-muted">
          <button
            type="button"
            onClick={toggleAll}
            className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            title={
              allCollapsed
                ? tSafe(t, 'changes.expandAll', undefined, 'Expand all')
                : tSafe(t, 'changes.collapseAll', undefined, 'Collapse all')
            }
          >
            {allCollapsed ? <IconChevronDown size={13} /> : <IconChevronUp size={13} />}
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            title={t('workspace.changes.refresh')}
          >
            <IconRefresh size={13} className={isLoading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Large diff protective notification banner */}
      {isLargeDiff && (
        <div
          data-testid="large-diff-banner"
          className="px-3 py-1.5 bg-zv-sunken border-b border-zv-line text-zv-secondary flex items-center gap-2 text-[11px] font-mono shrink-0"
        >
          <IconAlertCircle size={13} className="text-zv-accent shrink-0" />
          <span>
            {tSafe(
              t,
              'changes.largeChunkBanner',
              { lines: totalDiffLines },
              `Large diff (${totalDiffLines} lines) — rendered incrementally`
            )}
          </span>
        </div>
      )}

      {/* Commit Input Bar */}
      <div className="px-3 py-1.5 bg-zv-raised/40 border-b border-zv-line flex items-center gap-2 shrink-0">
        <input
          type="text"
          value={commitMessage}
          onChange={(e) => setCommitMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleCommit();
            }
          }}
          placeholder={tSafe(t, 'changes.commitPlaceholder', undefined, 'Commit message...')}
          className="flex-1 bg-zv-canvas border border-zv-line rounded px-2 py-1 text-[11px] text-zv-primary placeholder-zv-muted outline-none focus:border-zv-line-accent"
        />
        <button
          type="button"
          onClick={handleCommit}
          disabled={!commitMessage.trim() || isCommitting}
          className="flex items-center gap-1 px-2.5 py-1 rounded bg-zv-accent-solid text-zv-accent-contrast font-medium text-[11px] transition-opacity cursor-pointer disabled:opacity-50"
          title={tSafe(t, 'changes.commit', undefined, 'Commit')}
        >
          <IconSend size={11} className={isCommitting ? 'animate-spin' : ''} />
          <span>{tSafe(t, 'changes.commit', undefined, 'Commit')}</span>
        </button>
      </div>

      {/* Changed Files Cards Container */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin scrollbar-thumb-zv-scrollbar">
        {isLoading ? (
          <div className="flex items-center justify-center p-12 text-zv-muted text-[11.5px] gap-2">
            <IconRefresh size={14} className="animate-spin" />
            <span>{t('workspace.changes.calculating')}</span>
          </div>
        ) : !diffState || diffState.files.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-zv-muted">
            <IconCheck size={32} className="text-zv-success mb-2" />
            <p className="text-[12px] font-medium text-zv-primary">{t('workspace.changes.clean')}</p>
            <p className="text-[11px] text-zv-disabled mt-0.5">{t('workspace.changes.cleanBody')}</p>
          </div>
        ) : (
          diffState.files.map((item) => (
            <FileDiffCard
              key={item.file}
              diffItem={item}
              isCollapsed={Boolean(collapsedFiles[item.file])}
              isRevertArmed={armedRevertFile === item.file}
              onToggle={() => toggleFile(item.file)}
              onStage={handleStage}
              onUnstage={handleUnstage}
              onArmRevert={handleArmRevert}
              onConfirmRevert={(file) => void handleRevert(file)}
              onCancelRevert={clearArmedRevert}
            />
          ))
        )}
      </div>
    </div>
  );
};
