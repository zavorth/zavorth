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
  loadWorkspaceFileTree,
  openFileInEditor,
  closeFileTab,
  selectActiveTab,
} from '@/core/workspace/WorkspaceFilesBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { FileTypeIcon } from './FileTypeIcon';
import { CodeSyntaxView } from './CodeSyntaxView';
import type { FileTreeNode } from '../../../../electron/bridge/IpcContracts';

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
            ? 'bg-[#242330] text-[#ffffff] font-medium'
            : 'text-[#a3a0b3] hover:bg-[#1a1922] hover:text-[#ededef]'
        }`}
      >
        {node.isDirectory ? (
          <span className="shrink-0 text-[#6d6a7c] group-hover:text-[#a3a0b3]">
            {isOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </span>
        ) : (
          <span className="w-3 shrink-0" />
        )}

        <FileTypeIcon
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

export const FilesPane: React.FC = () => {
  const fileTree = useStore(fileTreeStore);
  const openFiles = useStore(openFilesStore);
  const activeFile = useStore(activeFileStore);
  const filter = useStore(fileFilterStore);
  const isLoading = useStore(isLoadingTreeStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  const [copied, setCopied] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);
  const [isTreeVisible, setIsTreeVisible] = useState(true);

  useEffect(() => {
    loadWorkspaceFileTree(activeWorkspace.path || undefined);
  }, [activeWorkspace.path]);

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
    <div className="flex-1 flex min-h-0 bg-[#16151b] overflow-hidden select-none">
      {/* ===================================================================== */}
      {/* LEFT SUBPANEL: File Explorer Tree (160px Compact / Collapsible)       */}
      {/* ===================================================================== */}
      {isTreeVisible && (
        <div className="w-40 shrink-0 border-r border-[#23222a] flex flex-col bg-[#141318]">
          {/* Search / Filter Input matching harness-studio files-pane.png */}
          <div className="p-2 border-b border-[#23222a]">
            <div className="flex items-center gap-1 px-1.5 py-1 rounded bg-[#1a1921] border border-[#2b2a36] text-[11px] text-[#8e8b9e] focus-within:border-[#4c4a5c]">
              <IconSearch size={12} className="shrink-0 text-[#656374]" />
              <input
                type="text"
                value={filter}
                onChange={(e) => fileFilterStore.set(e.target.value)}
                placeholder="Filter files..."
                className="w-full bg-transparent text-[#ededef] placeholder-[#656374] outline-none text-[11px]"
              />
              {filter && (
                <button
                  type="button"
                  onClick={() => fileFilterStore.set('')}
                  className="text-[#656374] hover:text-[#ededef]"
                >
                  <IconX size={11} />
                </button>
              )}
            </div>
          </div>

          {/* Tree Container */}
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin scrollbar-thumb-[#262530]">
            {isLoading ? (
              <div className="flex items-center justify-center p-6 text-[#726f82] text-[11.5px] gap-2">
                <IconRefresh size={13} className="animate-spin" />
                <span>Scanning...</span>
              </div>
            ) : displayedTree.length === 0 ? (
              <div className="p-4 text-center text-[#676476] text-[11px]">No files matching filter</div>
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
      <div className="flex-1 flex flex-col min-w-0 bg-[#16151b] overflow-hidden">
        {/* Open Documents Tabs Strip */}
        <div className="h-8 bg-[#121116] border-b border-[#23222a] flex items-center px-1 overflow-x-auto scrollbar-none gap-1 shrink-0">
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
                    ? 'bg-[#18171f] text-[#ededef] border-[#2c2b38] border-b-transparent'
                    : 'bg-[#131217] text-[#7d7a8d] border-transparent hover:bg-[#16151c] hover:text-[#b4b1c2]'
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
                  className="p-0.5 rounded hover:bg-[#252431] text-[#636173] group-hover:text-[#a09dae] hover:text-[#ededef]"
                  title="Close tab"
                >
                  <IconX size={11} />
                </button>
              </div>
            );
          })}
        </div>

        {activeFile ? (
          <>
            {/* Active File Subheader Breadcrumb & Actions Bar matching harness-studio */}
            <div className="h-7 px-2.5 bg-[#141318] border-b border-[#23222a] flex items-center justify-between text-[11px] shrink-0 text-[#858296]">
              {/* Path Breadcrumbs + Tree Toggle */}
              <div className="flex items-center gap-1.5 truncate">
                <button
                  type="button"
                  onClick={() => setIsTreeVisible(!isTreeVisible)}
                  className={`p-1 rounded hover:bg-[#1f1e28] transition-colors cursor-pointer shrink-0 ${
                    !isTreeVisible ? 'text-[#388bfd]' : 'text-[#858296] hover:text-[#ededef]'
                  }`}
                  title={isTreeVisible ? 'Collapse file tree' : 'Expand file tree'}
                >
                  {isTreeVisible ? <IconLayoutSidebarLeftCollapse size={13} /> : <IconLayoutSidebar size={13} />}
                </button>
                <span className="font-mono text-[#b3b0c4] truncate">{activeFile.relativePath}</span>
              </div>

              {/* Actions: Soft Wrap Toggle & Copy Path */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsWrapped(!isWrapped)}
                  className={`p-1 rounded hover:bg-[#1f1e28] transition-colors cursor-pointer ${
                    isWrapped ? 'text-[#388bfd]' : 'text-[#858296] hover:text-[#ededef]'
                  }`}
                  title={isWrapped ? 'Word wrap active (click for horizontal scroll)' : 'Word wrap disabled (click to wrap)'}
                >
                  {isWrapped ? <IconTextWrap size={13} /> : <IconTextWrapDisabled size={13} />}
                </button>

                <button
                  type="button"
                  onClick={handleCopyPath}
                  className="p-1 rounded hover:bg-[#1f1e28] text-[#858296] hover:text-[#ededef] transition-colors cursor-pointer"
                  title={copied ? 'Path copied!' : 'Copy relative path'}
                >
                  {copied ? (
                    <IconCheck size={13} className="text-[#22c55e]" />
                  ) : (
                    <IconCopy size={13} />
                  )}
                </button>
              </div>
            </div>

            {/* Code Content */}
            <CodeSyntaxView content={activeFile.content} language={activeFile.language} isWrapped={isWrapped} />
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#656374]">
            <IconFileCode size={36} className="text-[#343340] mb-2" />
            <p className="text-[12px] font-medium text-[#8e8b9e]">No file open</p>
            <p className="text-[11px] text-[#555364] mt-0.5">Select a file from the explorer on the left to inspect</p>
          </div>
        )}
      </div>
    </div>
  );
};
