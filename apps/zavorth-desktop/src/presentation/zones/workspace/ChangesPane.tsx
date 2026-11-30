import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconGitBranch,
  IconChevronDown,
  IconChevronRight,
  IconChevronUp,
  IconRefresh,
  IconCheck,
  IconFileDiff,
} from '@tabler/icons-react';
import {
  workspaceDiffStore,
  workspaceDiffErrorStore,
  workspaceDiffUnavailableStore,
  isLoadingDiffStore,
  loadWorkspaceDiff,
} from '@/core/workspace/WorkspaceFilesBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { FileTypeIcon } from './FileTypeIcon';
import { useTranslator } from '@zavorth/ui';
import type { WorkspaceDiffItem } from '../../../../electron/bridge/IpcContracts';

interface FileDiffCardProps {
  readonly diffItem: WorkspaceDiffItem;
  readonly isCollapsed: boolean;
  readonly onToggle: () => void;
}

const FileDiffCard: React.FC<FileDiffCardProps> = ({ diffItem, isCollapsed, onToggle }) => {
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

        {/* Additions / Deletions Stats Badge */}
        <div className="flex items-center gap-1.5 font-mono text-[11px] shrink-0">
          <span className="text-zv-success">+{diffItem.additions}</span>
          <span className="text-zv-danger">-{diffItem.deletions}</span>
        </div>
      </div>

      {/* File Diff Hunks Content */}
      {!isCollapsed && (
        <div className="border-t border-zv-line font-mono text-[11.5px] leading-[19px] overflow-x-auto select-text">
          {diffItem.hunks.map((hunk, index) => {
            const isAdd = hunk.type === 'add';
            const isDel = hunk.type === 'del';

            return (
              <div
                key={index}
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
                    isAdd
                      ? 'text-zv-success'
                      : isDel
                      ? 'text-zv-danger'
                      : 'text-transparent'
                  }`}
                >
                  {isAdd ? '+' : isDel ? '-' : ' '}
                </div>

                {/* Code Line Content */}
                <div
                  className={`flex-1 px-2 whitespace-pre overflow-x-auto font-mono text-[11.5px] ${
                    isAdd
                      ? 'text-zv-success'
                      : isDel
                      ? 'text-zv-danger'
                      : 'text-zv-secondary'
                  }`}
                >
                  {hunk.content || ' '}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const ChangesPane: React.FC = () => {
  const t = useTranslator();
  const diffState = useStore(workspaceDiffStore);
  const diffError = useStore(workspaceDiffErrorStore);
  const diffUnavailable = useStore(workspaceDiffUnavailableStore);
  const isLoading = useStore(isLoadingDiffStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});

  useEffect(() => {
    loadWorkspaceDiff(activeWorkspace?.path || undefined);
  }, [activeWorkspace?.path]);

  const handleRefresh = () => {
    loadWorkspaceDiff(activeWorkspace?.path || undefined);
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

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-zv-canvas overflow-hidden select-none">
      {/* Top Status & Controls Header matching changes-pane.png */}
      <div className="h-8 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-[11px] shrink-0">
        {/* Left: main -> working tree  3 files +4 -2 */}
        <div className="flex items-center gap-2 truncate">
          <div className="flex items-center gap-1 text-zv-secondary font-medium">
            <IconGitBranch size={13} className="text-zv-accent" />
            <span>{diffState?.branch || '—'}</span>
          </div>
          <span className="text-zv-disabled">→</span>
          <span className="text-zv-secondary">{t('workspace.changes.workingTree')}</span>

          <span className="text-zv-disabled mx-0.5">·</span>
          <span className="text-zv-muted">{diffState?.files.length ?? 0} files</span>

          <div className="flex items-center gap-1 ml-1 font-mono font-medium">
            <span className="text-zv-success">+{diffState?.totalAdditions ?? 0}</span>
            <span className="text-zv-danger">-{diffState?.totalDeletions ?? 0}</span>
            <span
              data-testid="changes-ship-churn"
              className="ml-1 font-mono text-[10.5px] text-zv-muted"
            >
              {`ship:${(diffState?.totalAdditions ?? 0) - (diffState?.totalDeletions ?? 0)} churn:${(diffState?.totalAdditions ?? 0) + (diffState?.totalDeletions ?? 0)}`}
            </span>
          </div>
        </div>

        {/* Right: Collapse/Expand All & Refresh */}
        <div className="flex items-center gap-1 text-zv-muted">
          <button
            type="button"
            onClick={toggleAll}
            className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            title={allCollapsed ? 'Expand all' : 'Collapse all'}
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

      {/* Changed Files Cards Container */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin scrollbar-thumb-zv-scrollbar">
        {isLoading ? (
          <div data-testid="changes-loading" className="flex items-center justify-center p-12 text-zv-muted text-[11.5px] gap-2">
            <IconRefresh size={14} className="animate-spin" />
            <span>{t('workspace.changes.calculating')}</span>
          </div>
        ) : diffError ? (
          <div data-testid="changes-error" className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2">
            <IconFileDiff size={28} className="text-zv-danger mb-1" />
            <p className="text-[12px] font-medium text-zv-danger">{diffError}</p>
            <button
              type="button"
              data-testid="changes-retry-btn"
              onClick={handleRefresh}
              className="mt-1 px-3 py-1 rounded border border-zv-line bg-zv-raised text-[11px] text-zv-primary hover:bg-zv-hover cursor-pointer"
            >
              {t('action.retry')}
            </button>
          </div>
        ) : diffUnavailable || !diffState ? (
          <div data-testid="changes-unavailable" className="flex flex-col items-center justify-center p-12 text-center text-zv-muted gap-2">
            <IconFileDiff size={28} className="text-zv-muted mb-1" />
            <p className="text-[12px] font-medium text-zv-primary">{t('statusbar.state.unavailable')}</p>
            <button
              type="button"
              data-testid="changes-retry-btn"
              onClick={handleRefresh}
              className="mt-1 px-3 py-1 rounded border border-zv-line bg-zv-raised text-[11px] text-zv-primary hover:bg-zv-hover cursor-pointer"
            >
              {t('action.retry')}
            </button>
          </div>
        ) : diffState.files.length === 0 ? (
          <div data-testid="changes-clean" className="flex flex-col items-center justify-center p-12 text-center text-zv-muted">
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
              onToggle={() => toggleFile(item.file)}
            />
          ))
        )}
      </div>
    </div>
  );
};
