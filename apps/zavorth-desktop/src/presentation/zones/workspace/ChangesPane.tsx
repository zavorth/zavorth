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
  isLoadingDiffStore,
  loadWorkspaceDiff,
} from '@/core/workspace/WorkspaceFilesBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { FileTypeIcon } from './FileTypeIcon';
import type { WorkspaceDiffItem } from '../../../../electron/bridge/IpcContracts';

interface FileDiffCardProps {
  readonly diffItem: WorkspaceDiffItem;
  readonly isCollapsed: boolean;
  readonly onToggle: () => void;
}

const FileDiffCard: React.FC<FileDiffCardProps> = ({ diffItem, isCollapsed, onToggle }) => {
  const ext = (diffItem.file.split('.').pop() || '').toLowerCase();

  return (
    <div className="border border-[#262531] rounded-md overflow-hidden bg-[#141318]">
      {/* File Card Header */}
      <div
        onClick={onToggle}
        className="px-3 py-1.5 bg-[#17161f] flex items-center justify-between text-[11.5px] cursor-pointer hover:bg-[#1c1b26] transition-colors select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[#696677]">
            {isCollapsed ? <IconChevronRight size={13} /> : <IconChevronDown size={13} />}
          </span>
          <FileTypeIcon extension={ext} size={13} />
          <span className="font-mono text-[#ededef] truncate font-medium">{diffItem.file}</span>
        </div>

        {/* Additions / Deletions Stats Badge */}
        <div className="flex items-center gap-1.5 font-mono text-[11px] shrink-0">
          <span className="text-[#22c55e]">+{diffItem.additions}</span>
          <span className="text-[#ef4444]">-{diffItem.deletions}</span>
        </div>
      </div>

      {/* File Diff Hunks Content */}
      {!isCollapsed && (
        <div className="border-t border-[#23222a] font-mono text-[11.5px] leading-[19px] overflow-x-auto select-text">
          {diffItem.hunks.map((hunk, index) => {
            const isAdd = hunk.type === 'add';
            const isDel = hunk.type === 'del';

            return (
              <div
                key={index}
                className={`flex items-stretch min-w-full ${
                  isAdd
                    ? 'bg-[#22c55e]/10 border-l-2 border-[#22c55e]'
                    : isDel
                    ? 'bg-[#ef4444]/10 border-l-2 border-[#ef4444]'
                    : 'hover:bg-[#191822]/60'
                }`}
              >
                {/* Line Number Gutter */}
                <div
                  className={`w-10 shrink-0 select-none text-right pr-2 font-mono text-[10.5px] ${
                    isAdd
                      ? 'text-[#22c55e]/80 bg-[#16271c]/40'
                      : isDel
                      ? 'text-[#ef4444]/80 bg-[#2b181a]/40'
                      : 'text-[#555260] bg-[#121116]'
                  }`}
                >
                  {isAdd ? hunk.newLine : isDel ? hunk.oldLine : hunk.newLine}
                </div>

                {/* Diff Symbol (+/-) */}
                <div
                  className={`w-4 shrink-0 select-none text-center font-mono text-[11px] font-bold ${
                    isAdd
                      ? 'text-[#22c55e]'
                      : isDel
                      ? 'text-[#ef4444]'
                      : 'text-transparent'
                  }`}
                >
                  {isAdd ? '+' : isDel ? '-' : ' '}
                </div>

                {/* Code Line Content */}
                <div
                  className={`flex-1 px-2 whitespace-pre overflow-x-auto font-mono text-[11.5px] ${
                    isAdd
                      ? 'text-[#86efac]'
                      : isDel
                      ? 'text-[#fca5a5]'
                      : 'text-[#c7c4d8]'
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
  const diffState = useStore(workspaceDiffStore);
  const isLoading = useStore(isLoadingDiffStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});

  useEffect(() => {
    loadWorkspaceDiff(activeWorkspace.path || undefined);
  }, [activeWorkspace.path]);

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

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#16151b] overflow-hidden select-none">
      {/* Top Status & Controls Header matching changes-pane.png */}
      <div className="h-8 px-3 bg-[#131217] border-b border-[#23222a] flex items-center justify-between text-[11px] shrink-0">
        {/* Left: main -> working tree  3 files +4 -2 */}
        <div className="flex items-center gap-2 truncate">
          <div className="flex items-center gap-1 text-[#b3b0c4] font-medium">
            <IconGitBranch size={13} className="text-[#388bfd]" />
            <span>{diffState?.branch || 'main'}</span>
          </div>
          <span className="text-[#5b5869]">→</span>
          <span className="text-[#8c899c]">working tree</span>

          <span className="text-[#5b5869] mx-0.5">·</span>
          <span className="text-[#7d7a8c]">{diffState?.files.length ?? 0} files</span>

          <div className="flex items-center gap-1 ml-1 font-mono font-medium">
            <span className="text-[#22c55e]">+{diffState?.totalAdditions ?? 0}</span>
            <span className="text-[#ef4444]">-{diffState?.totalDeletions ?? 0}</span>
          </div>
        </div>

        {/* Right: Collapse/Expand All & Refresh */}
        <div className="flex items-center gap-1 text-[#787588]">
          <button
            type="button"
            onClick={toggleAll}
            className="p-1 rounded hover:bg-[#1f1e29] hover:text-[#ededef] transition-colors cursor-pointer"
            title={allCollapsed ? 'Expand all' : 'Collapse all'}
          >
            {allCollapsed ? <IconChevronDown size={13} /> : <IconChevronUp size={13} />}
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            className="p-1 rounded hover:bg-[#1f1e29] hover:text-[#ededef] transition-colors cursor-pointer"
            title="Refresh diff"
          >
            <IconRefresh size={13} className={isLoading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Changed Files Cards Container */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin scrollbar-thumb-[#262530]">
        {isLoading ? (
          <div className="flex items-center justify-center p-12 text-[#726f82] text-[11.5px] gap-2">
            <IconRefresh size={14} className="animate-spin" />
            <span>Calculating git diff...</span>
          </div>
        ) : !diffState || diffState.files.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-[#676476]">
            <IconCheck size={32} className="text-[#22c55e] mb-2" />
            <p className="text-[12px] font-medium text-[#ededef]">Working tree clean</p>
            <p className="text-[11px] text-[#5b5869] mt-0.5">Zero uncommitted changes detected</p>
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
