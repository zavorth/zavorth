import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  IconDeviceFloppy,
  IconPin,
  IconAlertTriangle,
  IconTerminal,
  IconFilePlus,
  IconFolderPlus,
  IconFolder,
  IconPencil,
  IconEye,
} from '@tabler/icons-react';
import type { RightRailTab } from './DevPreviewPane';
import { middleClickHandlers } from '@/core/input/middleClick';
import { ZavorthCodeEditor } from '../ide/ZavorthCodeEditor';
import {
  fileTreeStore,
  openFilesStore,
  activeFileStore,
  fileFilterStore,
  isLoadingTreeStore,
  fileTreeErrorStore,
  fileOpenErrorStore,
  workspaceGrepResultsStore,
  isSearchingGrepStore,
  workspaceGrepErrorStore,
  loadWorkspaceFileTree,
  openFileInEditor,
  closeFileTab,
  selectActiveTab,
  saveFile,
  updateOpenFileContent,
  reloadFileFromDisk,
  saveFileWithConflictCheck,
  searchWorkspaceGrep,
} from '@/core/workspace/WorkspaceFilesBus';
import { activeWorkspaceStore, promptOpenProjectFolder } from '@/core/session/SessionBus';
import {
  $pendingOpenFilePath,
  consumePendingOpenFilePath,
} from '@/core/workspace/surfaceNavigationStore';
import {
  $workspaceLayout,
  setFilesTreeWidthAction,
  startHorizontalDrag,
  MIN_FILES_TREE_WIDTH,
  MAX_FILES_TREE_WIDTH,
} from '@/core/workspace/workspaceLayoutStorage';
import { FileTypeIcon } from './FileTypeIcon';
import { CodeSyntaxView } from './CodeSyntaxView';
import { useToast, useTranslator } from '@zavorth/ui';
import type { FileTreeNode, WorkspaceSearchMatch } from '../../../core/contracts/IpcContracts';
import { openFileInStudio } from '@/core/studio/StudioStore';

interface InlineCodeEditorProps {
  readonly content: string;
  readonly isWrapped: boolean;
  readonly onChange: (nextContent: string) => void;
  readonly onSave: () => void;
}

const InlineCodeEditor: React.FC<InlineCodeEditorProps> = ({
  content,
  isWrapped,
  onChange,
  onSave,
}) => {
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lineCount = Math.max(1, content.split('\n').length);

  const handleScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      onSave();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const nextValue = `${content.slice(0, start)}  ${content.slice(end)}`;
      onChange(nextValue);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  return (
    <div
      className="flex-1 min-h-0 flex bg-zv-code font-mono text-[12px] overflow-hidden"
      data-testid="files-inline-editor"
    >
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-10 shrink-0 overflow-hidden select-none py-2 pr-2 pl-2 text-right bg-zv-code-gutter-surface border-r border-zv-line-subtle text-zv-code-gutter text-[11px] leading-[20px]"
      >
        {Array.from({ length: lineCount }, (_, idx) => (
          <div key={idx}>{idx + 1}</div>
        ))}
      </div>
      <textarea
        ref={textareaRef}
        value={content}
        onChange={(e) => onChange(e.target.value)}
        onScroll={handleScroll}
        onKeyDown={handleKeyDown}
        wrap={isWrapped ? 'soft' : 'off'}
        spellCheck={false}
        data-testid="files-inline-textarea"
        className="flex-1 min-w-0 h-full resize-none bg-zv-code text-zv-code-plain font-mono text-[12px] leading-[20px] py-2 px-3 outline-none border-0 overflow-auto select-text"
      />
    </div>
  );
};

export interface FilesPaneProps {
  readonly onOpenFileInStudio?: (filePath: string) => void;
  readonly onSwitchTab?: (tab: RightRailTab) => void;
}

interface TreeNodeProps {
  readonly node: FileTreeNode;
  readonly depth: number;
  readonly activePath: string | null;
  readonly onSelect: (node: FileTreeNode, isDouble: boolean) => void;
}

const TreeNodeRow: React.FC<TreeNodeProps> = ({ node, depth, activePath, onSelect }) => {
  const [isOpen, setIsOpen] = useState(depth === 0);

  const isSelected = !node.isDirectory && activePath === node.path;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (node.isDirectory) {
      setIsOpen(!isOpen);
    } else {
      onSelect(node, false);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!node.isDirectory) {
      onSelect(node, true);
    }
  };

  return (
    <div>
      <div
        data-filepath={node.path}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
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

export const FilesPane: React.FC<FilesPaneProps> = ({ onOpenFileInStudio, onSwitchTab }) => {
  const t = useTranslator();
  const toast = useToast();
  const fileTree = useStore(fileTreeStore);
  const openFiles = useStore(openFilesStore);
  const activeFile = useStore(activeFileStore);
  const filter = useStore(fileFilterStore);
  const isLoading = useStore(isLoadingTreeStore);
  const fileTreeError = useStore(fileTreeErrorStore);
  const fileOpenError = useStore(fileOpenErrorStore);
  const grepResults = useStore(workspaceGrepResultsStore);
  const isSearchingGrep = useStore(isSearchingGrepStore);
  const grepError = useStore(workspaceGrepErrorStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const workspacePath = activeWorkspace?.path || '';

  const filterInputRef = useRef<HTMLInputElement>(null);
  const creationInputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);
  const [isTreeVisible, setIsTreeVisible] = useState(true);
  const [editorMode, setEditorMode] = useState<'preview' | 'edit'>('preview');
  const [pinnedTabs, setPinnedTabs] = useState<ReadonlySet<string>>(new Set<string>());
  const [previewTabPath, setPreviewTabPath] = useState<string | null>(null);
  const layout = useStore($workspaceLayout);
  const [creationMode, setCreationMode] = useState<'file' | 'folder' | null>(null);
  const [creationName, setCreationName] = useState('');
  const [isDraggingTree, setIsDraggingTree] = useState(false);
  const paneRootRef = useRef<HTMLDivElement | null>(null);
  const treePaneRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const pinTab = useCallback((filePath: string) => {
    setPinnedTabs((prev) => new Set([...prev, filePath]));
    setPreviewTabPath((prev) => (prev === filePath ? null : prev));
  }, []);

  const handleTreeResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    dragCleanupRef.current?.();
    setIsDraggingTree(true);
    const startW = treePaneRef.current?.getBoundingClientRect().width ?? layout.filesTreeWidth;
    const paneWidth = paneRootRef.current?.getBoundingClientRect().width ?? 420;
    const maxAllowed = Math.min(
      MAX_FILES_TREE_WIDTH,
      Math.max(MIN_FILES_TREE_WIDTH, paneWidth - 140),
    );
    dragCleanupRef.current = startHorizontalDrag(
      e.clientX,
      (deltaX) => {
        setFilesTreeWidthAction(
          Math.min(Math.max(startW + deltaX, MIN_FILES_TREE_WIDTH), maxAllowed),
        );
      },
      () => {
        dragCleanupRef.current = null;
        setIsDraggingTree(false);
      },
    );
  };

  useEffect(() => {
    loadWorkspaceFileTree(workspacePath || undefined);
  }, [workspacePath]);

  const pendingOpenFile = useStore($pendingOpenFilePath);

  const openTargetPathInEditor = useCallback(
    async (rawPath: string) => {
      const cleaned = String(rawPath || '').trim();
      if (!cleaned) return;
      const workspaceRoot = workspacePath;
      const normalizedRoot = workspaceRoot.replace(/[\\/]+$/, '');
      const relativePath =
        normalizedRoot && cleaned.toLowerCase().startsWith(`${normalizedRoot.toLowerCase()}`)
          ? cleaned.slice(normalizedRoot.length).replace(/^[\\/]+/, '') || cleaned
          : cleaned;
      const fileName = cleaned.split(/[\\/]/).pop() || cleaned;
      pinTab(cleaned);
      await openFileInEditor(
        {
          path: cleaned,
          relativePath,
          name: fileName,
          isDirectory: false,
        },
        workspaceRoot || undefined,
      );
    },
    [workspacePath, pinTab],
  );

  useEffect(() => {
    if (!pendingOpenFile) return;
    const target = consumePendingOpenFilePath();
    if (target) {
      void openTargetPathInEditor(target);
    }
  }, [pendingOpenFile, openTargetPathInEditor]);

  useEffect(() => {
    const handleOpenFileEvent = (rawEvent: Event) => {
      const custom = rawEvent as CustomEvent<{ readonly filePath?: string }>;
      const target = custom.detail?.filePath;
      if (target) {
        consumePendingOpenFilePath();
        void openTargetPathInEditor(target);
      }
    };
    window.addEventListener('zavorth:open-file', handleOpenFileEvent);
    return () => window.removeEventListener('zavorth:open-file', handleOpenFileEvent);
  }, [openTargetPathInEditor]);

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = creationName.trim();
    if (!raw || !creationMode) return;

    if (raw.includes('..') || raw.startsWith('/') || raw.startsWith('\\')) {
      toast.error(t('files.createError'));
      return;
    }

    const mode = creationMode;
    try {
      const targetRel = mode === 'folder' ? `${raw.replace(/[\\/]+$/, '')}/.gitkeep` : raw;
      const targetFull = workspacePath
        ? `${workspacePath.replace(/[\\/]+$/, '')}/${targetRel}`
        : targetRel;

      const result = await saveFile(targetFull, '', workspacePath);
      if (result.ok) {
        toast.success(mode === 'folder' ? t('files.createFolderSuccess') : t('files.createSuccess'));
        setCreationMode(null);
        setCreationName('');
        await loadWorkspaceFileTree(workspacePath || undefined);
        if (mode === 'file') {
          pinTab(targetFull);
          await openFileInEditor({
            path: targetFull,
            relativePath: targetRel,
            name: raw.split(/[\\/]/).pop() || raw,
            isDirectory: false,
          });
        }
      } else {
        toast.error(result.error || t('files.createError'));
      }
    } catch {
      toast.error(t('files.createError'));
    }
  };

  const handleCopyPath = () => {
    if (!activeFile) return;
    void navigator.clipboard.writeText(activeFile.relativePath || activeFile.path);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveActiveFile = useCallback(async () => {
    if (!activeFile) return;
    try {
      const result = await saveFileWithConflictCheck(
        activeFile.path,
        activeFile.content,
        activeFile.mtimeMs,
        workspacePath || undefined,
      );
      if (result.ok) {
        pinTab(activeFile.path);
        toast.success(t('files.saveSuccess'));
      } else if (result.conflict) {
        toast.warning(
          t('files.diskConflictToast'),
        );
      } else {
        toast.error(result.error || t('files.saveError'));
      }
    } catch {
      toast.error(t('files.saveError'));
    }
  }, [activeFile, workspacePath, pinTab, t, toast]);

  const handleUseDiskVersion = useCallback(async () => {
    if (!activeFile) return;
    const reloaded = await reloadFileFromDisk(activeFile.path, workspacePath || undefined);
    if (reloaded) {
      toast.success(t('files.reloadedFromDisk'));
    } else {
      toast.error(t('files.reloadError'));
    }
  }, [activeFile, workspacePath, t, toast]);

  const handleKeepMyChanges = useCallback(async () => {
    if (!activeFile) return;
    const result = await saveFileWithConflictCheck(
      activeFile.path,
      activeFile.content,
      undefined,
      workspacePath || undefined,
    );
    if (result.ok) {
      pinTab(activeFile.path);
      toast.success(t('files.saveSuccess'));
    } else {
      toast.error(result.error || t('files.saveError'));
    }
  }, [activeFile, workspacePath, pinTab, t, toast]);

  // Global Ctrl+S / Cmd+S handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeFile) {
          e.preventDefault();
          void handleSaveActiveFile();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeFile, handleSaveActiveFile]);

  const handleNodeSelect = async (node: FileTreeNode, isDouble: boolean) => {
    if (isDouble) {
      pinTab(node.path);
      await openFileInEditor(node);
      return;
    }

    // Single click preview mode
    if (pinnedTabs.has(node.path)) {
      await openFileInEditor(node);
      return;
    }

    // If there is an existing unpinned preview tab that is different, close it first
    if (previewTabPath && previewTabPath !== node.path && !pinnedTabs.has(previewTabPath)) {
      closeFileTab(previewTabPath);
    }

    setPreviewTabPath(node.path);
    await openFileInEditor(node);
  };

  // Filter tree nodes with real ?grep content support
  const isGrepQuery = filter.trim().startsWith('?grep ') || filter.trim().startsWith('?');
  const grepTerm = isGrepQuery
    ? filter.trim().replace(/^\?grep\s*/i, '').replace(/^\?/, '').trim()
    : '';

  useEffect(() => {
    if (!isGrepQuery || !grepTerm) {
      workspaceGrepResultsStore.set([]);
      workspaceGrepErrorStore.set(null);
      return;
    }

    const timer = setTimeout(() => {
      void searchWorkspaceGrep(grepTerm, workspacePath || undefined);
    }, 220);

    return () => clearTimeout(timer);
  }, [isGrepQuery, grepTerm, workspacePath]);

  const handleOpenGrepMatch = async (match: WorkspaceSearchMatch) => {
    pinTab(match.path);
    await openFileInEditor(
      {
        path: match.path,
        relativePath: match.relativePath,
        name: match.relativePath.split(/[\\/]/).pop() || match.relativePath,
        isDirectory: false,
      },
      workspacePath || undefined,
    );
  };

  const filterNodes = (nodes: readonly FileTreeNode[], query: string): readonly FileTreeNode[] => {
    if (!query.trim() || isGrepQuery) return nodes;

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

  const isLargeFile = activeFile?.isLargeFile || (activeFile ? activeFile.size > 1024 * 1024 : false);
  const sizeFormatted = activeFile
    ? activeFile.size > 1024 * 1024
      ? `${(activeFile.size / (1024 * 1024)).toFixed(2)} MB`
      : activeFile.size > 1024
      ? `${(activeFile.size / 1024).toFixed(1)} KB`
      : `${activeFile.size} B`
    : '';

  const hasExplorerContent =
    fileTree.length > 0 || activeFile !== null || creationMode !== null || filter.trim().length > 0;

  const renderExplorerToolbar = (withBottomBorder: boolean) => (
    <div
      className={`p-2 flex items-center gap-1 shrink-0 ${
        withBottomBorder ? 'border-b border-zv-line' : ''
      }`}
    >
      <div className="flex-1 min-w-0 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zv-sunken/60 text-[11px] text-zv-secondary focus-within:bg-zv-sunken transition-colors">
        <IconSearch size={12} stroke={1.5} className="shrink-0 text-zv-muted" />
        <input
          ref={filterInputRef}
          type="text"
          value={filter}
          onChange={(e) => fileFilterStore.set(e.target.value)}
          placeholder={t('files.searchContentPlaceholder')}
          className="w-full min-w-0 bg-transparent text-zv-primary placeholder-zv-muted/70 outline-none text-[11px]"
        />
        {filter ? (
          <button
            type="button"
            data-testid="files-filter-clear-btn"
            onClick={() => {
              fileFilterStore.set('');
              filterInputRef.current?.focus();
            }}
            className="text-zv-muted hover:text-zv-primary shrink-0 p-0.5 rounded hover:bg-zv-hover cursor-pointer"
            title={t('workspace.files.clearFilter')}
          >
            <IconX size={11} stroke={1.5} />
          </button>
        ) : null}
      </div>

      <div className="flex items-center shrink-0 text-zv-muted">
        <button
          type="button"
          data-testid="files-new-file-btn"
          onClick={() => {
            setCreationMode((prev) => (prev === 'file' ? null : 'file'));
            setCreationName('');
          }}
          className={`p-1 rounded-md hover:text-zv-primary transition-colors cursor-pointer ${
            creationMode === 'file' ? 'bg-zv-raised text-zv-primary' : 'hover:bg-zv-hover'
          }`}
          title={t('files.newFile')}
          aria-label={t('files.newFile')}
        >
          <IconFilePlus size={13} stroke={1.5} />
        </button>
        <button
          type="button"
          data-testid="files-new-folder-btn"
          onClick={() => {
            setCreationMode((prev) => (prev === 'folder' ? null : 'folder'));
            setCreationName('');
          }}
          className={`p-1 rounded-md hover:text-zv-primary transition-colors cursor-pointer ${
            creationMode === 'folder' ? 'bg-zv-raised text-zv-primary' : 'hover:bg-zv-hover'
          }`}
          title={t('files.newFolder')}
          aria-label={t('files.newFolder')}
        >
          <IconFolderPlus size={13} stroke={1.5} />
        </button>
        <button
          type="button"
          data-testid="files-refresh-btn"
          onClick={() => void loadWorkspaceFileTree(workspacePath || undefined)}
          className="p-1 rounded-md hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          title={t('files.refresh')}
          aria-label={t('files.refresh')}
        >
          <IconRefresh size={13} stroke={1.5} className={isLoading ? 'animate-spin' : ''} />
        </button>
      </div>
    </div>
  );

  const renderEmptyViewer = (showWorkspaceActions: boolean) => (
    <div className="flex-1 flex flex-col items-center justify-center px-5 py-6 text-center text-zv-muted select-none">
      {showWorkspaceActions ? (
        <IconFolder size={28} stroke={1.25} className="text-zv-muted/40 mb-2.5" />
      ) : (
        <IconFileCode size={28} stroke={1.25} className="text-zv-muted/40 mb-2.5" />
      )}
      <p className="text-[12.5px] font-medium text-zv-secondary">
        {t('workspace.files.noFileOpen')}
      </p>
      <p className="text-[11px] text-zv-muted/70 mt-1 max-w-[240px] leading-relaxed">
        {t('workspace.files.noFileOpenHint')}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-1.5 mt-4">
        {showWorkspaceActions ? (
          <>
            <button
              type="button"
              onClick={() => void promptOpenProjectFolder(t('sidebar.openProjectFolder'))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-raised/70 hover:bg-zv-raised border border-zv-line text-[11.5px] font-medium text-zv-primary transition-colors cursor-pointer"
            >
              <IconFolderPlus size={13} stroke={1.4} />
              <span>{t('sidebar.openProjectFolder')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreationMode('file');
                setCreationName('');
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-zv-hover text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
            >
              <IconFilePlus size={13} stroke={1.4} />
              <span>{t('files.newFile')}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (!isTreeVisible) setIsTreeVisible(true);
              setTimeout(() => filterInputRef.current?.focus(), 50);
            }}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            title={t('common.search')}
          >
            <IconSearch size={13} stroke={1.4} />
            <span>{t('common.search')}</span>
          </button>
        )}

        {onSwitchTab && (
          <button
            type="button"
            onClick={() => onSwitchTab('terminal')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            title={t('commandPalette.action.openTerminal')}
          >
            <IconTerminal size={13} stroke={1.4} />
            <span>{t('common.terminal')}</span>
          </button>
        )}
      </div>
    </div>
  );

  if (!hasExplorerContent && !isLoading) {
    return (
      <div className="flex-1 flex flex-col min-h-0 bg-zv-canvas overflow-hidden select-none">
        {renderExplorerToolbar(true)}
        {fileTreeError ? (
          <div
            data-testid="files-tree-error"
            className="mx-3 mt-2 px-3 py-2 rounded-lg bg-zv-danger-soft border border-zv-line-danger text-[11px] text-zv-danger flex items-center justify-between gap-2"
          >
            <span className="truncate">{fileTreeError}</span>
            <button
              type="button"
              data-testid="files-tree-retry"
              onClick={() => void loadWorkspaceFileTree(workspacePath || undefined)}
              className="px-2 py-0.5 rounded bg-zv-raised text-zv-primary border border-zv-line text-[10.5px] shrink-0 cursor-pointer"
            >
              {t('action.retry')}
            </button>
          </div>
        ) : (
          <div className="px-3 pt-2 text-[11px] text-zv-muted text-center">
            {t('common.empty')}
          </div>
        )}
        {fileOpenError ? (
          <div
            data-testid="files-open-error"
            className="mx-3 mt-2 px-3 py-2 rounded-lg bg-zv-danger-soft border border-zv-line-danger text-[11px] text-zv-danger"
          >
            {fileOpenError}
          </div>
        ) : null}
        {renderEmptyViewer(true)}
      </div>
    );
  }

  return (
    <div
      ref={paneRootRef}
      className="flex-1 flex min-h-0 bg-zv-canvas overflow-hidden select-none relative"
    >
      {isDraggingTree && (
        <div
          data-testid="files-tree-drag-shield"
          className="fixed inset-0 z-50 cursor-col-resize select-none pointer-events-auto"
        />
      )}

      {/* ===================================================================== */}
      {/* LEFT SUBPANEL: File Explorer Tree (Resizable / Collapsible)           */}
      {/* ===================================================================== */}
      {isTreeVisible && (
        <>
          <div
            ref={treePaneRef}
            style={{
              width: `${layout.filesTreeWidth}px`,
              minWidth: `${MIN_FILES_TREE_WIDTH}px`,
              maxWidth: 'calc(100% - 140px)',
            }}
            className="shrink-0 flex flex-col bg-zv-canvas"
          >
            {renderExplorerToolbar(false)}

            {/* Tree Container with Inline File/Folder Creation at top */}
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin scrollbar-thumb-zv-scrollbar">
              {creationMode && (
                <form
                  onSubmit={handleCreateItem}
                  data-testid="files-creation-form"
                  className="mx-1 mb-1.5 p-1.5 rounded-lg bg-zv-raised border border-zv-line-strong flex flex-col gap-1 animate-in fade-in duration-100 shadow-sm"
                >
                  <span className="px-1 text-[10px] font-medium text-zv-muted">
                    {creationMode === 'file' ? t('files.newFile') : t('files.newFolder')}
                  </span>
                  <div className="flex items-center gap-1.5 px-1">
                    {creationMode === 'file' ? (
                      <IconFileCode size={12} stroke={1.5} className="text-zv-secondary shrink-0" />
                    ) : (
                      <IconFolder size={12} stroke={1.5} className="text-zv-secondary shrink-0" />
                    )}
                    <input
                      ref={creationInputRef}
                      type="text"
                      value={creationName}
                      onChange={(e) => setCreationName(e.target.value)}
                      placeholder={
                        creationMode === 'file' ? t('files.createPrompt') : t('files.createFolderPrompt')
                      }
                      className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[11px] text-zv-primary placeholder:text-zv-muted/70 font-mono"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setCreationMode(null);
                          setCreationName('');
                        }
                      }}
                    />
                    <button
                      type="submit"
                      disabled={!creationName.trim()}
                      className="p-0.5 text-zv-success hover:bg-zv-hover rounded disabled:opacity-30 cursor-pointer shrink-0"
                      title={creationMode === 'file' ? t('files.newFile') : t('files.newFolder')}
                    >
                      <IconCheck size={12} stroke={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreationMode(null);
                        setCreationName('');
                      }}
                      className="p-0.5 text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer shrink-0"
                      title={t('action.cancel')}
                    >
                      <IconX size={12} stroke={1.5} />
                    </button>
                  </div>
                </form>
              )}

              {isGrepQuery && grepTerm ? (
                isSearchingGrep ? (
                  <div className="flex items-center justify-center p-6 text-zv-muted text-[11.5px] gap-2" data-testid="files-grep-loading">
                    <IconRefresh size={13} className="animate-spin" />
                    <span>{t('files.grepSearching')}</span>
                  </div>
                ) : grepError ? (
                  <div className="p-3 text-[11px] text-zv-secondary bg-zv-raised/70 border border-zv-line rounded-lg m-1" data-testid="files-grep-error">
                    {grepError}
                  </div>
                ) : grepResults.length === 0 ? (
                  <div className="p-4 flex flex-col items-center justify-center text-center gap-1.5 text-zv-muted text-[11px]" data-testid="files-grep-empty">
                    <span>{t('files.grepEmpty')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        fileFilterStore.set('');
                        filterInputRef.current?.focus();
                      }}
                      className="text-[10.5px] text-zv-primary hover:underline cursor-pointer"
                    >
                      {t('workspace.files.clearFilter')}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5" data-testid="files-grep-results">
                    {grepResults.map((match, idx) => (
                      <button
                        key={`${match.path}:${match.line}:${match.column}:${idx}`}
                        type="button"
                        onClick={() => void handleOpenGrepMatch(match)}
                        data-testid="files-grep-match"
                        className="w-full text-left px-2 py-1.5 rounded hover:bg-zv-hover transition-colors cursor-pointer group flex flex-col gap-0.5"
                      >
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span className="text-[11px] font-medium text-zv-primary truncate">
                            {match.relativePath}
                          </span>
                          <span className="text-[10px] font-mono text-zv-muted shrink-0">
                            :{match.line}
                          </span>
                        </div>
                        <span className="text-[10.5px] font-mono text-zv-muted group-hover:text-zv-secondary truncate">
                          {match.preview.trim()}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : isLoading ? (
                <div className="flex items-center justify-center p-6 text-zv-muted text-[11.5px] gap-2">
                  <IconRefresh size={13} className="animate-spin" />
                  <span>{t('workspace.files.scanning')}</span>
                </div>
              ) : displayedTree.length === 0 ? (
                filter.trim().length > 0 ? (
                  <div className="p-4 flex flex-col items-center justify-center text-center gap-1.5 text-zv-muted text-[11px]">
                    <span>{t('workspace.files.empty')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        fileFilterStore.set('');
                        filterInputRef.current?.focus();
                      }}
                      className="text-[10.5px] text-zv-primary hover:underline cursor-pointer"
                    >
                      {t('workspace.files.clearFilter')}
                    </button>
                  </div>
                ) : null
              ) : (
                displayedTree.map((node) => (
                  <TreeNodeRow
                    key={node.path}
                    node={node}
                    depth={0}
                    activePath={activeFile ? activeFile.path : null}
                    onSelect={handleNodeSelect}
                  />
                ))
              )}
            </div>
          </div>

          <div
            role="separator"
            aria-orientation="vertical"
            data-testid="files-tree-resize-handle"
            onMouseDown={handleTreeResizeStart}
            className="group relative w-[7px] -ml-[3px] -mr-[3px] h-full cursor-col-resize flex items-stretch justify-center shrink-0 z-30 select-none"
          >
            <div className="w-px h-full bg-zv-line group-hover:w-[2px] group-hover:bg-zv-primary/50 group-active:w-[2px] group-active:bg-zv-primary/80 transition-all" />
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* RIGHT SUBPANEL: Open Tabs, Breadcrumb & Code Viewer                   */}
      {/* ===================================================================== */}
      <div className="flex-1 flex flex-col min-w-[140px] bg-zv-canvas overflow-hidden">
        {/* Open Documents Tabs Strip (only shown when files are open) */}
        {openFiles.length > 0 && (
          <div className="h-8 bg-zv-code border-b border-zv-line/60 flex items-center px-1 overflow-x-auto scrollbar-none gap-1 shrink-0">
            {openFiles.map((file) => {
              const isActive = activeFile?.path === file.path;
              const ext = (file.path.split('.').pop() || '').toLowerCase();
              const fileName = file.relativePath.split(/[\\/]/).pop() || file.relativePath;
              const isPreview = previewTabPath === file.path && !pinnedTabs.has(file.path);

              return (
                <div
                  key={file.path}
                  data-tabpath={file.path}
                  {...middleClickHandlers(() => {
                    closeFileTab(file.path);
                    if (previewTabPath === file.path) {
                      setPreviewTabPath(null);
                    }
                  })}
                  onClick={() => selectActiveTab(file.path)}
                  onDoubleClick={() => pinTab(file.path)}
                  className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-t-md text-[11.5px] cursor-pointer transition-colors border-t border-x ${
                    isActive
                      ? 'bg-zv-canvas text-zv-primary border-zv-line border-b-transparent'
                      : 'bg-zv-canvas text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
                  } ${isPreview ? 'italic opacity-90' : 'font-medium not-italic'}`}
                  title={isPreview ? `${fileName} (Preview tab - double click to pin)` : fileName}
                >
                  <FileTypeIcon extension={ext} size={12} />
                  <span className={`truncate max-w-[140px] ${isPreview ? 'italic' : 'font-medium not-italic'}`}>
                    {fileName}
                  </span>
                  {file.isDirty && (
                    <span
                      data-testid="file-tab-dirty-dot"
                      className="text-[10px] leading-none text-zv-warning shrink-0"
                      title={t('files.unsavedChanges')}
                      aria-label={t('files.unsavedChanges')}
                    >
                      ●
                    </span>
                  )}
                  {isPreview && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        pinTab(file.path);
                      }}
                      className="p-0.5 rounded text-zv-muted hover:text-zv-primary opacity-60 group-hover:opacity-100 cursor-pointer"
                      title="Pin tab"
                    >
                      <IconPin size={10} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeFileTab(file.path);
                      if (previewTabPath === file.path) {
                        setPreviewTabPath(null);
                      }
                    }}
                    className="p-0.5 rounded hover:bg-zv-hover text-zv-muted group-hover:text-zv-primary hover:text-zv-primary cursor-pointer"
                    title={t('workspace.files.closeTab')}
                  >
                    <IconX size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {activeFile ? (
          <>
            {/* Active file subheader breadcrumb & actions bar */}
            <div className="h-7 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-[11px] shrink-0 text-zv-muted">
              {/* Path Breadcrumbs + Tree Toggle */}
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                <button
                  type="button"
                  onClick={() => setIsTreeVisible(!isTreeVisible)}
                  className={`p-1 rounded hover:bg-zv-hover transition-colors cursor-pointer shrink-0 ${
                    !isTreeVisible ? 'bg-zv-raised text-zv-primary' : 'text-zv-muted hover:text-zv-primary'
                  }`}
                  title={isTreeVisible ? 'Collapse file tree' : 'Expand file tree'}
                >
                  {isTreeVisible ? <IconLayoutSidebarLeftCollapse size={13} /> : <IconLayoutSidebar size={13} />}
                </button>
                <span className="font-mono text-zv-secondary truncate">{activeFile.relativePath}</span>
                {sizeFormatted && (
                  <span className="text-[10px] text-zv-muted font-mono shrink-0">({sizeFormatted})</span>
                )}
              </div>

              {/* Actions: Preview/Edit Toggle, Soft Wrap Toggle, Save & Copy Path */}
              <div className="flex items-center gap-1 shrink-0">
                {!isLargeFile && (
                  <div
                    role="group"
                    aria-label={t('files.modeLabel')}
                    className="inline-flex items-center p-0.5 rounded bg-zv-sunken border border-zv-line"
                    data-testid="files-mode-toggle"
                  >
                    <button
                      type="button"
                      onClick={() => setEditorMode('preview')}
                      aria-pressed={editorMode === 'preview'}
                      data-testid="files-mode-preview-btn"
                      className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                        editorMode === 'preview'
                          ? 'bg-zv-raised text-zv-primary'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      <IconEye size={11} />
                      <span>{t('files.modePreview')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorMode('edit')}
                      aria-pressed={editorMode === 'edit'}
                      data-testid="files-mode-edit-btn"
                      className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                        editorMode === 'edit'
                          ? 'bg-zv-raised text-zv-primary'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      <IconPencil size={11} />
                      <span>{t('files.modeEdit')}</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSaveActiveFile}
                  data-testid="files-save-btn"
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] border transition-colors cursor-pointer ${
                    activeFile.isDirty
                      ? 'bg-zv-raised border-zv-line-strong text-zv-primary font-medium hover:bg-zv-hover'
                      : 'bg-zv-sunken hover:bg-zv-hover border-zv-line text-zv-secondary hover:text-zv-primary'
                  }`}
                  title={`${t('files.saveFile')} (Ctrl+S)`}
                >
                  <IconDeviceFloppy size={12} />
                  <span>{t('files.saveFile')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsWrapped(!isWrapped)}
                  className={`p-1 rounded hover:bg-zv-hover transition-colors cursor-pointer ${
                    isWrapped ? 'bg-zv-raised text-zv-primary' : 'text-zv-muted hover:text-zv-primary'
                  }`}
                  title={isWrapped ? 'Word wrap active' : 'Word wrap disabled'}
                >
                  {isWrapped ? <IconTextWrap size={13} /> : <IconTextWrapDisabled size={13} />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!activeFile) return;
                    let binaryData: Uint8Array | undefined;
                    if (activeFile.binaryBase64) {
                      try {
                        const raw = atob(activeFile.binaryBase64);
                        const bytes = new Uint8Array(raw.length);
                        for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
                        binaryData = bytes;
                      } catch {
                        binaryData = undefined;
                      }
                    }
                    openFileInStudio(activeFile.relativePath || activeFile.path, activeFile.content, activeFile.language, undefined, binaryData);
                    onOpenFileInStudio?.(activeFile.relativePath || activeFile.path);
                  }}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] bg-zv-sunken/60 hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer mr-1"
                  title={t('chat.diff.openInStudio')}
                >
                  <span>{t('chat.diff.openInStudio')}</span>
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

            {/* External Disk Conflict Banner */}
            {activeFile.diskModifiedExternally && (
              <div
                data-testid="file-disk-conflict-banner"
                className="px-3 py-1.5 bg-zv-warning-soft border-b border-zv-line-warning/30 text-zv-warning flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0"
              >
                <div className="flex items-center gap-2 font-medium min-w-0">
                  <IconAlertTriangle size={13} className="shrink-0" />
                  <span className="truncate">
                    {t('files.diskConflictBanner')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleUseDiskVersion()}
                    data-testid="conflict-use-disk-btn"
                    className="px-2 py-0.5 rounded bg-zv-canvas hover:bg-zv-hover border border-zv-line text-zv-primary text-[10.5px] font-medium transition-colors cursor-pointer"
                  >
                    {t('files.useDiskVersion')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleKeepMyChanges()}
                    data-testid="conflict-keep-mine-btn"
                    className="px-2 py-0.5 rounded bg-zv-raised hover:bg-zv-hover border border-zv-line-strong text-zv-primary text-[10.5px] font-medium transition-colors cursor-pointer"
                  >
                    {t('files.keepMyChanges')}
                  </button>
                </div>
              </div>
            )}

            {/* > 1 MB Protective Guard Banner */}
            {isLargeFile && (
              <div
                data-testid="large-file-guard-banner"
                className="px-3 py-1.5 bg-zv-warning-soft border-b border-zv-line-warning/30 text-zv-warning flex items-center gap-2 text-[11px] shrink-0 font-medium"
              >
                <IconAlertTriangle size={13} className="shrink-0" />
                <span>
                  {t('files.largeFileBanner', { size: sizeFormatted })}
                </span>
              </div>
            )}

            {/* Code Content (Zavorth Native CodeMirror 6+ Editor with Monaco Parity) */}
            {editorMode === 'edit' && !isLargeFile ? (
              <ZavorthCodeEditor
                filePath={activeFile.path}
                value={activeFile.content}
                onChange={(next) => {
                  pinTab(activeFile.path);
                  updateOpenFileContent(activeFile.path, next);
                }}
                onSave={() => void handleSaveActiveFile()}
              />
            ) : (
              <ZavorthCodeEditor
                filePath={activeFile.path}
                value={activeFile.content}
                readOnly={isLargeFile}
                onChange={(next) => {
                  if (isLargeFile) return;
                  setEditorMode('edit');
                  pinTab(activeFile.path);
                  updateOpenFileContent(activeFile.path, next);
                }}
                onSave={() => void handleSaveActiveFile()}
              />
            )}
          </>
        ) : (
          renderEmptyViewer(false)
        )}
      </div>
    </div>
  );
};
