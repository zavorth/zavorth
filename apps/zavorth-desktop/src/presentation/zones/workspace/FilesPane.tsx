import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconSearch,
  IconChevronRight,
  IconChevronDown,
  IconCopy,
  IconCheck,
  IconX,
  IconFileCode,
  IconRefresh,
  IconTextWrap,
  IconTextWrapDisabled,
  IconLayoutSidebar,
  IconLayoutSidebarLeftCollapse,
} from '@tabler/icons-react';
import {
  fileTreeStore,
  openFilesStore,
  activeFileStore,
  fileFilterStore,
  isLoadingTreeStore,
  fileTreeErrorStore,
  fileOpenErrorStore,
  loadWorkspaceFileTree,
  openFileInEditor,
  closeFileTab,
  selectActiveTab,
} from '@/core/workspace/WorkspaceFilesBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { FileTypeIcon } from './FileTypeIcon';
import { CodeSyntaxView } from './CodeSyntaxView';
import { useTranslator } from '@zavorth/ui';
import type { FileTreeNode } from '../../../../electron/bridge/IpcContracts';
import { openFileInStudio } from '@/core/studio/StudioStore';

export interface FilesPaneProps {
  readonly onOpenFileInStudio?: (filePath: string) => void;
}

interface TreeNodeProps {
  readonly node: FileTreeNode;
  readonly depth: number;
  readonly activePath: string | null;
  readonly onSelect: (node: FileTreeNode) => void;
}

const TreeNodeRow: React.FC<TreeNodeProps> = ({ node, depth, activePath, onSelect }) => {
  const [isOpen, setIsOpen] = useState(depth === 0);

  const isSelected = !node.isDirectory && activePath === node.path;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (node.isDirectory) {
      setIsOpen(!isOpen);
    } else {
      onSelect(node);
    }
  };

  return (
    <div>
      <div
        data-filepath={node.path}
        onClick={handleClick}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        className={`flex items-center gap-1.5 py-1 pr-2 rounded text-[12px] cursor-pointer transition-colors group select-none ${
          isSelected
            ? 'bg-zv-raised text-zv-primary font-medium'
            : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
        }`}
      >
        {node.isDirectory ? (
          <span className="shrink-0 text-zv-muted group-hover:text-zv-primary">
            {isOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </span>
        ) : (
          <span className="w-3 shrink-0" />
        )}

        <FileTypeIcon
          fileName={node.name}
          extension={node.extension}
          isDirectory={node.isDirectory}
          isOpen={isOpen}
          size={13}
        />

        <span className="truncate flex-1">{node.name}</span>
      </div>

      {node.isDirectory && isOpen && node.children && (
        <div>
          {node.children.map((child) => (
            <TreeNodeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              activePath={activePath}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const FilesPane: React.FC<FilesPaneProps> = ({ onOpenFileInStudio }) => {
  const t = useTranslator();
  const fileTree = useStore(fileTreeStore);
  const openFiles = useStore(openFilesStore);
  const activeFile = useStore(activeFileStore);
  const filter = useStore(fileFilterStore);
  const isLoading = useStore(isLoadingTreeStore);
  const treeError = useStore(fileTreeErrorStore);
  const fileOpenError = useStore(fileOpenErrorStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  const [copied, setCopied] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);
  const [isTreeVisible, setIsTreeVisible] = useState(true);

  useEffect(() => {
    loadWorkspaceFileTree(activeWorkspace?.path || undefined);
  }, [activeWorkspace?.path]);

  const handleCopyPath = () => {
    if (!activeFile) return;
    navigator.clipboard.writeText(activeFile.relativePath || activeFile.path);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Filter tree nodes
  const filterNodes = (nodes: readonly FileTreeNode[], query: string): readonly FileTreeNode[] => {
    if (!query.trim()) return nodes;
    const lower = query.toLowerCase();

    const matches: FileTreeNode[] = [];
    for (const node of nodes) {
      if (node.name.toLowerCase().includes(lower)) {
        matches.push(node);
      } else if (node.isDirectory && node.children) {
        const matchingChildren = filterNodes(node.children, query);
        if (matchingChildren.length > 0) {
          matches.push({ ...node, children: matchingChildren });
        }
      }
    }
    return matches;
  };

  const displayedTree = filterNodes(fileTree, filter);

  const lineCount = activeFile ? activeFile.content.split('\n').length : 0;
  const sizeFormatted = activeFile
    ? activeFile.size > 1024
      ? `${(activeFile.size / 1024).toFixed(1)} KB`
      : `${activeFile.size} B`
    : '';

  return (
    <div className="flex-1 flex min-h-0 bg-zv-canvas overflow-hidden select-none">
      {/* ===================================================================== */}
      {/* LEFT SUBPANEL: File Explorer Tree (160px Compact / Collapsible)       */}
      {/* ===================================================================== */}
      {isTreeVisible && (
        <div className="w-40 shrink-0 border-r border-zv-line flex flex-col bg-zv-canvas">
          {/* Search / filter input */}
          <div className="p-2 border-b border-zv-line">
            <div className="flex items-center gap-1 px-1.5 py-1 rounded bg-zv-canvas border border-zv-line text-[11px] text-zv-secondary focus-within:border-zv-line-accent">
              <IconSearch size={12} className="shrink-0 text-zv-muted" />
              <input
                type="text"
                value={filter}
                onChange={(e) => fileFilterStore.set(e.target.value)}
                placeholder={t('workspace.files.filter')}
                className="w-full bg-transparent text-zv-primary placeholder-zv-muted outline-none text-[11px]"
              />
              {filter && (
                <button
                  type="button"
                  onClick={() => fileFilterStore.set('')}
                  className="text-zv-muted hover:text-zv-primary"
                >
                  <IconX size={11} />
                </button>
              )}
            </div>
          </div>

          {/* Tree Container */}
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin scrollbar-thumb-zv-scrollbar">
            {isLoading ? (
              <div className="flex items-center justify-center p-6 text-zv-muted text-[11.5px] gap-2">
                <IconRefresh size={13} className="animate-spin" />
                <span>{t('workspace.files.scanning')}</span>
              </div>
            ) : treeError ? (
              <div data-testid="files-tree-error" className="p-4 flex flex-col items-center text-center gap-2 text-[11px] text-zv-danger">
                <span>{treeError}</span>
                <button
                  type="button"
                  data-testid="files-tree-retry"
                  onClick={() => void loadWorkspaceFileTree(activeWorkspace?.path || undefined)}
                  className="px-2.5 py-1 rounded border border-zv-line bg-zv-raised text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  {t('action.retry')}
                </button>
              </div>
            ) : displayedTree.length === 0 ? (
              <div className="p-4 text-center text-zv-muted text-[11px]">{filter.trim() ? t('workspace.files.empty') : t('common.empty')}</div>
            ) : (
              displayedTree.map((node) => (
                <TreeNodeRow
                  key={node.path}
                  node={node}
                  depth={0}
                  activePath={activeFile ? activeFile.path : null}
                  onSelect={(selected) => openFileInEditor(selected)}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* RIGHT SUBPANEL: Open Tabs, Breadcrumb & Code Viewer                   */}
      {/* ===================================================================== */}
      <div className="flex-1 flex flex-col min-w-0 bg-zv-canvas overflow-hidden">
        {/* Open Documents Tabs Strip */}
        <div className="h-8 bg-zv-code border-b border-zv-line flex items-center px-1 overflow-x-auto scrollbar-none gap-1 shrink-0">
          {openFiles.map((file) => {
            const isActive = activeFile?.path === file.path;
            const ext = (file.path.split('.').pop() || '').toLowerCase();
            const fileName = file.relativePath.split('/').pop() || file.relativePath;

            return (
              <div
                key={file.path}
                data-tabpath={file.path}
                onClick={() => selectActiveTab(file.path)}
                className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-t-md text-[11.5px] font-medium cursor-pointer transition-colors border-t border-x ${
                  isActive
                    ? 'bg-zv-canvas text-zv-primary border-zv-line border-b-transparent'
                    : 'bg-zv-canvas text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
                }`}
              >
                <FileTypeIcon extension={ext} size={12} />
                <span className="truncate max-w-[140px]">{fileName}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeFileTab(file.path);
                  }}
                  className="p-0.5 rounded hover:bg-zv-hover text-zv-muted group-hover:text-zv-primary hover:text-zv-primary"
                  title={t('workspace.files.closeTab')}
                >
                  <IconX size={11} />
                </button>
              </div>
            );
          })}
        </div>

        {activeFile ? (
          <>
            {/* Active file subheader breadcrumb & actions bar */}
            <div className="h-7 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-[11px] shrink-0 text-zv-muted">
              {/* Path Breadcrumbs + Tree Toggle */}
              <div className="flex items-center gap-1.5 truncate">
                <button
                  type="button"
                  onClick={() => setIsTreeVisible(!isTreeVisible)}
                  className={`p-1 rounded hover:bg-zv-hover transition-colors cursor-pointer shrink-0 ${
                    !isTreeVisible ? 'text-zv-accent' : 'text-zv-muted hover:text-zv-primary'
                  }`}
                  title={isTreeVisible ? 'Collapse file tree' : 'Expand file tree'}
                >
                  {isTreeVisible ? <IconLayoutSidebarLeftCollapse size={13} /> : <IconLayoutSidebar size={13} />}
                </button>
                <span className="font-mono text-zv-secondary truncate">{activeFile.relativePath}</span>
              </div>

              {/* Actions: Soft Wrap Toggle & Copy Path */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsWrapped(!isWrapped)}
                  className={`p-1 rounded hover:bg-zv-hover transition-colors cursor-pointer ${
                    isWrapped ? 'text-zv-accent' : 'text-zv-muted hover:text-zv-primary'
                  }`}
                  title={isWrapped ? 'Word wrap active (click for horizontal scroll)' : 'Word wrap disabled (click to wrap)'}
                >
                  {isWrapped ? <IconTextWrap size={13} /> : <IconTextWrapDisabled size={13} />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!activeFile) return;
                    openFileInStudio(activeFile.relativePath || activeFile.path, activeFile.content, activeFile.language);
                    onOpenFileInStudio?.(activeFile.relativePath || activeFile.path);
                  }}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] bg-zv-sunken/60 hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer mr-1"
                  title="Open file in Zavorth Studio"
                >
                  
                  <span>Open in Studio</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyPath}
                  className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                  title={copied ? 'Path copied!' : 'Copy relative path'}
                >
                  {copied ? (
                    <IconCheck size={13} className="text-zv-success" />
                  ) : (
                    <IconCopy size={13} />
                  )}
                </button>
              </div>
            </div>

            {/* Code Content */}
            <CodeSyntaxView content={activeFile.content} language={activeFile.language} isWrapped={isWrapped} />
          </>
        ) : fileOpenError ? (
          <div data-testid="files-open-error" className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zv-muted gap-2">
            <IconFileCode size={36} className="text-zv-danger mb-1" />
            <p className="text-[12px] font-medium text-zv-danger">{fileOpenError}</p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zv-muted">
            <IconFileCode size={36} className="text-zv-disabled mb-2" />
            <p className="text-[12px] font-medium text-zv-secondary">{t('workspace.files.noFileOpen')}</p>
            <p className="text-[11px] text-zv-disabled mt-0.5">{t('workspace.files.noFileOpenHint')}</p>
          </div>
        )}
      </div>
    </div>
  );
};
