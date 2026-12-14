import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { middleClickHandlers } from '@/core/input/middleClick';
import { useStore } from '@nanostores/react';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconArrowBackUp,
  IconAt,
  IconBook,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCode,
  IconCopy,
  IconEdit,
  IconEye,
  IconFile,
  IconFilePlus,
  IconFileText,
  IconFiles,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconGitBranch,
  IconGitCompare,
  IconHistory,
  IconBug,
  IconPlayerStop,
  IconLayoutBottombar,
  IconLayoutColumns,
  IconLayoutSidebar,
  IconLayoutSidebarRight,
  IconLoader2,
  IconPhoto,
  IconPin,
  IconPlayerPlay,
  IconPlus,
  IconRadar2,
  IconRefresh,
  IconSearch,
  IconSparkles,
  IconTable,
  IconTerminal2,
  IconTrash,
  IconWorld,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  activeFileStore,
  closeFileTab,
  fileTreeStore,
  loadWorkspaceFileTree,
  openFileInEditor,
  openFilesStore,
  saveFileWithConflictCheck,
  searchWorkspaceGrep,
  selectActiveTab,
  updateOpenFileContent,
  workspaceDiffStore,
  workspaceGrepResultsStore,
} from '@/core/workspace/WorkspaceFilesBus';
import {
  activeSessionIdStore,
  activeWorkspaceStore,
  createNewSession,
  promptOpenProjectFolder,
} from '@/core/session/SessionBus';
import type { FileTreeNode } from '../../../core/contracts/IpcContracts';
import { IPC_CHANNELS } from '../../../core/contracts/IpcContracts';
import { ZavorthCodeEditor, type EditorSelectionRange } from './ZavorthCodeEditor';
import { TerminalPane, pendingTerminalCommandStore } from '../workspace/TerminalPane';
import { ChangesPane } from '../workspace/ChangesPane';
import { ChatStreamView } from '../workspace/ChatStreamView';
import { DevPreviewPane } from '../workspace/DevPreviewPane';
import { TwoLineComposer } from '../composer/TwoLineComposer';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  chatMessagesStore,
  chatSessionIdStore,
  sendMessageToGateway,
  sessionSubagentsStore,
} from '@/core/gateway/GatewayStores';
import {
  addComposerQuote,
  injectComposerContext,
} from '@/core/workspace/surfaceNavigationStore';
import { DocumentModel } from '@/core/workbench/DocumentModel';
import { FastApplyCoordinator } from '@/core/workbench/FastApplyCoordinator';
import {
  acceptAllStagedPatches,
  acceptStagedPatch,
  appliedPatchBatchesStore,
  multiFilePatchQueueStore,
  rejectAllStagedPatches,
  rejectStagedPatch,
  rollbackLastAppliedBatch,
  stageMultiFilePatches,
} from '@/core/workbench/MultiFilePatchQueue';
import {
  localHistoryByPathStore,
  recordLocalFileSnapshot,
} from '@/core/workbench/LocalHistoryStore';
import { StudioMarkdownViewer } from '../studio/viewers/StudioMarkdownViewer';
import { StudioJsonViewer } from '../studio/viewers/StudioJsonViewer';
import { StudioPdfViewer } from '../studio/viewers/StudioPdfViewer';
import { StudioEpubViewer } from '../studio/viewers/StudioEpubViewer';
import { StudioMediaViewer } from '../studio/viewers/StudioMediaViewer';
import { StudioSpreadsheetViewer } from '../studio/viewers/StudioSpreadsheetViewer';
import { StudioOfficeViewer } from '../studio/viewers/StudioOfficeViewer';
import { IdeSplitDiffViewer } from './IdeSplitDiffViewer';
import './ide-cursor-theme.css';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface IdeWorkspaceViewProps {
  readonly onExitIdeMode: () => void;
}

interface OutlineSymbol {
  readonly name: string;
  readonly kind: string;
  readonly line: number;
}

interface IdeContentSearchMatch {
  readonly filePath: string;
  readonly fileName: string;
  readonly line: number;
  readonly preview: string;
}

interface IdeContextMenuState {
  readonly x: number;
  readonly y: number;
  readonly path: string;
  readonly name: string;
  readonly isDir: boolean;
}

interface IdeDiagnosticItem {
  readonly id: string;
  readonly severity: 'error' | 'warning';
  readonly filePath: string;
  readonly fileName: string;
  readonly line: number;
  readonly message: string;
}

type DocumentViewCategory =
  | 'code'
  | 'markdown'
  | 'json'
  | 'spreadsheet'
  | 'pdf'
  | 'epub'
  | 'office'
  | 'media';

const fastApplyCoordinator = new FastApplyCoordinator();

function classifyFileCategory(fileName: string): DocumentViewCategory {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (ext === 'md' || ext === 'mdx' || ext === 'markdown') return 'markdown';
  if (ext === 'json' || ext === 'jsonc') return 'json';
  if (ext === 'csv' || ext === 'tsv' || ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
    return 'spreadsheet';
  }
  if (ext === 'pdf') return 'pdf';
  if (ext === 'epub') return 'epub';
  if (ext === 'docx' || ext === 'pptx' || ext === 'odp' || ext === 'odt' || ext === 'rtf') {
    return 'office';
  }
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'mp4', 'webm', 'mp3', 'wav', 'ogg'].includes(ext)) {
    return 'media';
  }
  return 'code';
}

function extractOutlineSymbols(content: string): readonly OutlineSymbol[] {
  const results: OutlineSymbol[] = [];
  const lines = content.split('\n');
  const pattern =
    /^\s*(?:export\s+)?(?:async\s+)?(function|class|interface|type|const|let|def|fn|struct)\s+([A-Za-z0-9_$]+)/;
  for (let i = 0; i < lines.length; i += 1) {
    const m = (lines[i] ?? '').match(pattern);
    if (m?.[1] && m?.[2]) {
      results.push({ kind: m[1], name: m[2], line: i + 1 });
    }
  }
  return results.slice(0, 40);
}

function getFileBaseName(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

function collectBufferDiagnostics(
  files: readonly { readonly path: string; readonly name?: string; readonly content: string }[],
): readonly IdeDiagnosticItem[] {
  const diagnostics: IdeDiagnosticItem[] = [];
  for (const file of files) {
    const fileName = file.name || getFileBaseName(file.path);
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    if (ext === 'json' && file.content.trim().length > 0) {
      try {
        JSON.parse(file.content);
      } catch (err: unknown) {
        diagnostics.push({
          id: `${file.path}-json`,
          severity: 'error',
          filePath: file.path,
          fileName,
          line: 1,
          message: err instanceof Error ? err.message : 'Invalid JSON syntax',
        });
      }
    }
    const lines = file.content.split('\n');
    let braceBalance = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      for (const ch of line) {
        if (ch === '{') braceBalance += 1;
        else if (ch === '}') braceBalance -= 1;
      }
      if (/\b(?:TODO|FIXME)\b/.test(line)) {
        diagnostics.push({
          id: `${file.path}-todo-${i + 1}`,
          severity: 'warning',
          filePath: file.path,
          fileName,
          line: i + 1,
          message: line.trim().slice(0, 80),
        });
      }
    }
    if (braceBalance !== 0 && ['ts', 'tsx', 'js', 'jsx', 'css', 'rs', 'go'].includes(ext)) {
      diagnostics.push({
        id: `${file.path}-brace`,
        severity: 'error',
        filePath: file.path,
        fileName,
        line: lines.length,
        message: `Unbalanced curly braces (delta ${braceBalance > 0 ? `+${braceBalance}` : braceBalance})`,
      });
    }
  }
  return diagnostics.slice(0, 30);
}

function flattenWorkspaceFiles(nodes: readonly FileTreeNode[]): readonly FileTreeNode[] {
  const out: FileTreeNode[] = [];
  const walk = (list: readonly FileTreeNode[]) => {
    for (const node of list) {
      if (!node.isDirectory) out.push(node);
      if (node.children && node.children.length > 0) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

const IdeFileGlyph: React.FC<{ readonly fileName: string }> = ({ fileName }) => {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  const category = classifyFileCategory(fileName);
  if (category === 'pdf') return <IconFileText size={13} stroke={1.6} className="shrink-0 text-[#F87171]" />;
  if (category === 'epub') return <IconBook size={13} stroke={1.6} className="shrink-0 text-[#A78BFA]" />;
  if (category === 'spreadsheet') return <IconTable size={13} stroke={1.6} className="shrink-0 text-[#34D399]" />;
  if (category === 'media') return <IconPhoto size={13} stroke={1.6} className="shrink-0 text-[#38BDF8]" />;
  if (category === 'office') return <IconFileText size={13} stroke={1.6} className="shrink-0 text-[#60A5FA]" />;

  const badgeMap: Record<string, { label: string; colorVar: string }> = {
    ts: { label: 'TS', colorVar: 'var(--ide-ext-ts)' },
    tsx: { label: 'TX', colorVar: 'var(--ide-ext-tsx)' },
    js: { label: 'JS', colorVar: 'var(--ide-ext-js)' },
    jsx: { label: 'JX', colorVar: 'var(--ide-ext-tsx)' },
    json: { label: '{}', colorVar: 'var(--ide-ext-json)' },
    css: { label: '#', colorVar: 'var(--ide-ext-css)' },
    scss: { label: 'S', colorVar: 'var(--ide-ext-scss)' },
    html: { label: '<>', colorVar: 'var(--ide-ext-html)' },
    md: { label: 'M', colorVar: 'var(--ide-ext-md)' },
    py: { label: 'PY', colorVar: 'var(--ide-ext-py)' },
    rs: { label: 'RS', colorVar: 'var(--ide-ext-rs)' },
    go: { label: 'GO', colorVar: 'var(--ide-ext-go)' },
  };
  const info = badgeMap[ext];
  if (!info) {
    return <IconFile size={13} stroke={1.6} className="shrink-0 text-[#7A7A82]" />;
  }
  return (
    <span
      style={{ color: info.colorVar }}
      className="inline-flex w-3.5 shrink-0 items-center justify-center font-mono text-[9px] font-bold tracking-tighter"
    >
      {info.label}
    </span>
  );
};

const IdeTreeRow: React.FC<{
  readonly node: FileTreeNode;
  readonly depth: number;
  readonly activePath: string | null;
  readonly gitStatusMap: Readonly<Record<string, string>>;
  readonly filterText: string;
  readonly renamingPath: string | null;
  readonly renameValue: string;
  readonly onRenameValueChange: (val: string) => void;
  readonly onCommitRename: () => void;
  readonly onCancelRename: () => void;
  readonly onContextMenu: (ev: React.MouseEvent, node: FileTreeNode) => void;
  readonly onSelectFile: (path: string) => void;
}> = ({
  node,
  depth,
  activePath,
  gitStatusMap,
  filterText,
  renamingPath,
  renameValue,
  onRenameValueChange,
  onCommitRename,
  onCancelRename,
  onContextMenu,
  onSelectFile,
}) => {
  const [expanded, setExpanded] = useState(depth < 1);
  const isDir = node.isDirectory;
  const isSelected = !isDir && activePath === node.path;
  const normalizedFilter = filterText.trim().toLowerCase();
  if (!isDir && normalizedFilter && !node.name.toLowerCase().includes(normalizedFilter)) {
    return null;
  }
  const gitBadge = !isDir ? gitStatusMap[node.path] : undefined;
  const isRenaming = renamingPath === node.path;

  return (
    <div>
      {isRenaming ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCommitRename();
          }}
          style={{ paddingLeft: `${10 + depth * 12}px` }}
          className="flex h-[24px] items-center pr-2"
        >
          <input
            type="text"
            autoFocus
            value={renameValue}
            onChange={(e) => onRenameValueChange(e.target.value)}
            onBlur={onCancelRename}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onCancelRename();
            }}
            className="h-5 w-full rounded border border-[#3B82F6] bg-[#181818] px-1.5 text-[11.5px] text-[#F4F4F5] focus:outline-none"
          />
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            if (isDir) setExpanded((e) => !e);
            else onSelectFile(node.path);
          }}
          onContextMenu={(ev) => onContextMenu(ev, node)}
          style={{ paddingLeft: `${10 + depth * 12}px` }}
          className={`flex h-[24px] w-full items-center gap-1.5 pr-2 text-left text-[12px] transition-colors cursor-pointer ${
            isSelected
              ? 'bg-[#26262B] text-[#F4F4F5]'
              : 'text-[#B4B4BC] hover:bg-[#1E1E22] hover:text-[#E4E4E7]'
          }`}
        >
          {isDir ? (
            <>
              {expanded ? (
                <IconChevronDown size={12} stroke={1.8} className="shrink-0 text-[#7A7A82]" />
              ) : (
                <IconChevronRight size={12} stroke={1.8} className="shrink-0 text-[#7A7A82]" />
              )}
              <IconFolder size={13.5} stroke={1.6} className="shrink-0 text-[#8E8E98]" />
            </>
          ) : (
            <>
              <span className="w-3 shrink-0" />
              <IdeFileGlyph fileName={node.name} />
            </>
          )}
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          {gitBadge && (
            <span
              className={`shrink-0 font-mono text-[9.5px] font-semibold ${
                gitBadge === 'A' || gitBadge === 'U' ? 'text-zv-success' : 'text-zv-warning'
              }`}
            >
              {gitBadge}
            </span>
          )}
        </button>
      )}
      {isDir && expanded && node.children && node.children.length > 0 && (
        <div>
          {node.children.map((child) => (
            <IdeTreeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              activePath={activePath}
              gitStatusMap={gitStatusMap}
              filterText={filterText}
              renamingPath={renamingPath}
              renameValue={renameValue}
              onRenameValueChange={onRenameValueChange}
              onCommitRename={onCommitRename}
              onCancelRename={onCancelRename}
              onContextMenu={onContextMenu}
              onSelectFile={onSelectFile}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Unified Cursor Dark Zavorth IDE Mode.
 * Left: File Explorer + Simplified Symbol Outline | Center: Universal Document/Code Editor (CodeMirror 6+, Markdown, JSON, PDF, EPUB, Spreadsheets, Office, Media) + Ctrl+K Inline Diff (FastApplyCoordinator) + Checkpoints + Real Problems/Output/Terminal | Right: Unified Real ChatStreamView + TwoLineComposer sharing the exact same active session.
 */
export const IdeWorkspaceView: React.FC<IdeWorkspaceViewProps> = ({ onExitIdeMode }) => {
  const t = useTranslator();
  const fileTree = useStore(fileTreeStore);
  const openFiles = useStore(openFilesStore);
  const activeFile = useStore(activeFileStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const chatSessionId = useStore(chatSessionIdStore);
  const workspaceDiff = useStore(workspaceDiffStore);
  const workspaceGrepResults = useStore(workspaceGrepResultsStore);
  const sessionSubagentsMap = useStore(sessionSubagentsStore);
  const chatMessages = useStore(chatMessagesStore);
  const stagedPatches = useStore(multiFilePatchQueueStore);
  const appliedBatches = useStore(appliedPatchBatchesStore);
  const localHistoryByPath = useStore(localHistoryByPathStore);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [breakpointsByPath, setBreakpointsByPath] = useState<Readonly<Record<string, readonly number[]>>>({});
  const [debugStatus, setDebugStatus] = useState<{
    readonly active: boolean;
    readonly state: string;
    readonly entryFile?: string;
    readonly outputLines: readonly string[];
  }>({ active: false, state: 'idle', outputLines: [] });

  const [indexedSymbols, setIndexedSymbols] = useState<
    readonly { readonly name: string; readonly kind: string; readonly filePath: string; readonly relativePath: string; readonly line: number }[]
  >([]);
  const [worktreesOpen, setWorktreesOpen] = useState(false);
  const [worktrees, setWorktrees] = useState<
    readonly { readonly path: string; readonly head: string; readonly branch: string; readonly isMain: boolean }[]
  >([]);
  const [newWorktreeBranch, setNewWorktreeBranch] = useState('');
  const [worktreeNotice, setWorktreeNotice] = useState<string | null>(null);
  const [referencesList, setReferencesList] = useState<
    readonly { readonly filePath: string; readonly line: number; readonly character: number }[] | null
  >(null);
  const [gitNotice, setGitNotice] = useState<string | null>(null);
  const [gitBranches, setGitBranches] = useState<readonly { readonly name: string; readonly current: boolean }[]>([]);
  const [gitBranchesOpen, setGitBranchesOpen] = useState(false);
  const [blameText, setBlameText] = useState<string | null>(null);
  const [autoVerifyLoop, setAutoVerifyLoop] = useState(true);

  // Resizable panel dimensions
  const [explorerWidth, setExplorerWidth] = useState(236);
  const [chatWidth, setChatWidth] = useState(376);
  const [terminalHeight, setTerminalHeight] = useState(185);
  const [isResizing, setIsResizing] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [splitEditorOpen, setSplitEditorOpen] = useState(false);
  const [splitBrowserOpen, setSplitBrowserOpen] = useState(false);
  const [diffReviewOpen, setDiffReviewOpen] = useState(false);
  const [scriptsMenuOpen, setScriptsMenuOpen] = useState(false);
  const [diskPackageScripts, setDiskPackageScripts] = useState<Readonly<Record<string, string>>>({});

  const [leftTab, setLeftTab] = useState<'files' | 'search' | 'git'>('files');
  const [bottomTab, setBottomTab] = useState<'terminal' | 'problems' | 'output' | 'debug'>('terminal');
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [openEditorsOpen, setOpenEditorsOpen] = useState(false);
  const [treeFilterOpen, setTreeFilterOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCaseSensitive, setSearchCaseSensitive] = useState(false);
  const [treeFilter, setTreeFilter] = useState('');
  const [creatingKind, setCreatingKind] = useState<'file' | 'folder' | null>(null);
  const [createName, setCreateName] = useState('');
  const [contextMenu, setContextMenu] = useState<IdeContextMenuState | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [jumpToLineRequest, setJumpToLineRequest] = useState<{ readonly line: number; readonly seq: number } | null>(
    null,
  );
  const [docViewMode, setDocViewMode] = useState<'code' | 'preview'>('code');
  const [quickOpenOpen, setQuickOpenOpen] = useState(false);
  const [quickOpenQuery, setQuickOpenQuery] = useState('');
  const [projectDiagnostics, setProjectDiagnostics] = useState<readonly IdeDiagnosticItem[]>([]);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [toggleMinimapSeq, setToggleMinimapSeq] = useState(0);
  const [activeCtrlKTargetPath, setActiveCtrlKTargetPath] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [projectRules, setProjectRules] = useState<string>(() => {
    try {
      return localStorage.getItem('zavorth.ide.projectRules') || '';
    } catch {
      return '';
    }
  });

  // Inline diff + Turn checkpoints + Selection + @ context state
  const [editorSelection, setEditorSelection] = useState<EditorSelectionRange | null>(null);
  const [proposedByPath, setProposedByPath] = useState<Readonly<Record<string, string>>>({});
  const [checkpointsByPath, setCheckpointsByPath] = useState<Readonly<Record<string, string>>>({});
  const [mentionPickerOpen, setMentionPickerOpen] = useState(false);
  const [composerSeed, setComposerSeed] = useState('');

  useEffect(() => {
    if (fileTree.length === 0) {
      void loadWorkspaceFileTree();
    }
  }, [fileTree.length]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const mod = ev.ctrlKey || ev.metaKey;
      const key = ev.key.toLowerCase();
      if (mod && ev.shiftKey && key === 'f') {
        ev.preventDefault();
        setExplorerOpen(true);
        setLeftTab('search');
      } else if (mod && ev.shiftKey && key === 'p') {
        ev.preventDefault();
        setQuickOpenQuery('>');
        setQuickOpenOpen(true);
      } else if (mod && ev.shiftKey && key === 'd') {
        ev.preventDefault();
        setDiffReviewOpen((v) => !v);
      } else if (mod && key === 'p') {
        ev.preventDefault();
        setQuickOpenQuery('');
        setQuickOpenOpen((v) => !v);
      } else if (mod && key === 'j') {
        ev.preventDefault();
        setTerminalOpen((v) => !v);
      } else if (mod && key === 'b') {
        ev.preventDefault();
        setExplorerOpen((v) => !v);
      } else if (mod && key === 'l') {
        ev.preventDefault();
        setChatOpen((v) => !v);
      } else if (ev.key === 'Escape') {
        if (quickOpenOpen) setQuickOpenOpen(false);
        if (contextMenu) setContextMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu, quickOpenOpen]);

  // Trigger disk workspace grep & codebase symbol index query when searchQuery changes
  useEffect(() => {
    if (leftTab !== 'search' || !searchQuery.trim() || !activeWorkspace?.path || !desktopBridge.isElectron) {
      setIndexedSymbols([]);
      return;
    }
    const timer = setTimeout(() => {
      void searchWorkspaceGrep(searchQuery, activeWorkspace.path);
      void desktopBridge
        .sendIpc<{
          readonly symbols?: readonly {
            readonly name: string;
            readonly kind: string;
            readonly filePath: string;
            readonly relativePath: string;
            readonly line: number;
          }[];
        }>(IPC_CHANNELS.IDE_INDEX_QUERY, {
          workspacePath: activeWorkspace.path,
          query: searchQuery,
          limit: 15,
        })
        .then((res) => {
          if (Array.isArray(res?.symbols)) setIndexedSymbols(res.symbols);
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [activeWorkspace?.path, leftTab, searchQuery]);

  const refreshWorktrees = useCallback(async () => {
    if (!activeWorkspace?.path || !desktopBridge.isElectron) return;
    const res = await desktopBridge
      .sendIpc<{
        readonly ok: boolean;
        readonly worktrees?: readonly { readonly path: string; readonly head: string; readonly branch: string; readonly isMain: boolean }[];
      }>(IPC_CHANNELS.WORKSPACE_WORKTREE_LIST, { workspacePath: activeWorkspace.path })
      .catch(() => null);
    if (res?.ok && Array.isArray(res.worktrees)) {
      setWorktrees(res.worktrees);
    }
  }, [activeWorkspace?.path]);

  useEffect(() => {
    if (worktreesOpen) {
      void refreshWorktrees();
    }
  }, [worktreesOpen, refreshWorktrees]);

  const handleLspGoToDefinition = useCallback(
    async (line: number, character: number) => {
      if (!activeFile || !activeWorkspace?.path || !desktopBridge.isElectron) return;
      const res = await desktopBridge
        .sendIpc<{
          readonly ok: boolean;
          readonly result?: { readonly filePath: string; readonly line: number; readonly character: number } | null;
        }>(IPC_CHANNELS.IDE_LSP_REQUEST, {
          method: 'definition',
          workspacePath: activeWorkspace.path,
          filePath: activeFile.path,
          content: activeFile.content,
          line,
          character,
          languageId: activeFile.language || 'typescript',
        })
        .catch(() => null);
      if (res?.ok && res.result?.filePath) {
        const targetPath = res.result.filePath;
        const existing = openFilesStore.get().find((f) => f.path === targetPath);
        if (existing) selectActiveTab(existing.path);
        else await openFileInEditor({ path: targetPath });
        setJumpToLineRequest({ line: res.result.line, seq: Date.now() });
      }
    },
    [activeFile, activeWorkspace?.path],
  );

  const handleLspHoverInfo = useCallback(
    async (line: number, character: number): Promise<string | null> => {
      if (!activeFile || !activeWorkspace?.path || !desktopBridge.isElectron) return null;
      const res = await desktopBridge
        .sendIpc<{ readonly ok: boolean; readonly result?: { readonly contents?: string } | null }>(
          IPC_CHANNELS.IDE_LSP_REQUEST,
          {
            method: 'hover',
            workspacePath: activeWorkspace.path,
            filePath: activeFile.path,
            content: activeFile.content,
            line,
            character,
            languageId: activeFile.language || 'typescript',
          },
        )
        .catch(() => null);
      return res?.ok && res.result?.contents ? res.result.contents : null;
    },
    [activeFile, activeWorkspace?.path],
  );

  const handleLspCompletions = useCallback(
    async (line: number, character: number) => {
      if (!activeFile || !activeWorkspace?.path || !desktopBridge.isElectron) return [];
      const res = await desktopBridge
        .sendIpc<{
          readonly ok: boolean;
          readonly result?: readonly { readonly label: string; readonly detail?: string; readonly insertText?: string }[];
        }>(IPC_CHANNELS.IDE_LSP_REQUEST, {
          method: 'completion',
          workspacePath: activeWorkspace.path,
          filePath: activeFile.path,
          content: activeFile.content,
          line,
          character,
          languageId: activeFile.language || 'typescript',
        })
        .catch(() => null);
      return res?.ok && Array.isArray(res.result) ? res.result : [];
    },
    [activeFile, activeWorkspace?.path],
  );

  const handleLspFindReferences = useCallback(
    async (line: number, character: number) => {
      if (!activeFile || !activeWorkspace?.path || !desktopBridge.isElectron) return;
      const res = await desktopBridge
        .sendIpc<{
          readonly ok: boolean;
          readonly result?: readonly { readonly filePath: string; readonly line: number; readonly character: number }[];
        }>(IPC_CHANNELS.IDE_LSP_REQUEST, {
          method: 'references',
          workspacePath: activeWorkspace.path,
          filePath: activeFile.path,
          content: activeFile.content,
          line,
          character,
          languageId: activeFile.language || 'typescript',
        })
        .catch(() => null);
      if (res?.ok && Array.isArray(res.result) && res.result.length > 0) {
        setReferencesList(res.result);
      }
    },
    [activeFile, activeWorkspace?.path],
  );

  const handleLspRenameSymbol = useCallback(
    async (line: number, character: number, newName: string) => {
      if (!activeFile || !activeWorkspace?.path || !desktopBridge.isElectron) return;
      const res = await desktopBridge
        .sendIpc<{
          readonly ok: boolean;
          readonly result?: readonly {
            readonly filePath: string;
            readonly startLine: number;
            readonly startChar: number;
            readonly endLine: number;
            readonly endChar: number;
            readonly newText: string;
          }[];
        }>(IPC_CHANNELS.IDE_LSP_REQUEST, {
          method: 'rename',
          workspacePath: activeWorkspace.path,
          filePath: activeFile.path,
          content: activeFile.content,
          line,
          character,
          newName,
          languageId: activeFile.language || 'typescript',
        })
        .catch(() => null);
      if (!res?.ok || !Array.isArray(res.result) || res.result.length === 0) return;

      // Group edits per file and apply in reverse order so offsets stay valid
      const byFile = new Map<string, typeof res.result[number][]>();
      for (const ed of res.result) {
        const list = byFile.get(ed.filePath) ?? [];
        list.push(ed);
        byFile.set(ed.filePath, list);
      }
      for (const [targetPath, edits] of byFile.entries()) {
        const doc = openFilesStore.get().find((f) => f.path === targetPath);
        if (!doc) continue;
        const lines = doc.content.split('\n');
        const sorted = [...edits].sort((a, b) => b.startLine - a.startLine || b.startChar - a.startChar);
        for (const ed of sorted) {
          const lnIdx = Math.max(0, ed.startLine - 1);
          const lineText = lines[lnIdx] ?? '';
          lines[lnIdx] = lineText.slice(0, ed.startChar) + ed.newText + lineText.slice(ed.endChar);
        }
        updateOpenFileContent(targetPath, lines.join('\n'));
      }
    },
    [activeFile, activeWorkspace?.path],
  );

  const handleFormatAndSave = useCallback(async () => {
    if (!activeFile) return;
    let nextContent = activeFile.content;
    if (activeWorkspace?.path && desktopBridge.isElectron) {
      const fmt = await desktopBridge
        .sendIpc<{ readonly ok: boolean; readonly formatted?: string }>(IPC_CHANNELS.IDE_FORMAT_DOCUMENT, {
          workspacePath: activeWorkspace.path,
          filePath: activeFile.path,
          content: activeFile.content,
        })
        .catch(() => null);
      if (fmt?.ok && typeof fmt.formatted === 'string' && fmt.formatted !== activeFile.content) {
        nextContent = fmt.formatted;
        updateOpenFileContent(activeFile.path, nextContent);
      }
    }
    recordLocalFileSnapshot(activeFile.path, nextContent, 'Saved');
    await saveFileWithConflictCheck(activeFile.path, nextContent);
    void runProjectDiagnostics();
  }, [activeFile, activeWorkspace?.path]);

  useEffect(() => {
    if (!activeFile || !activeWorkspace?.path || !desktopBridge.isElectron) {
      setBlameText(null);
      return;
    }
    let cancelled = false;
    void desktopBridge
      .sendIpc<{ readonly ok: boolean; readonly blame?: { readonly author: string; readonly summary: string; readonly commit: string } | null }>(
        IPC_CHANNELS.WORKSPACE_GIT_BLAME_LINE,
        { workspacePath: activeWorkspace.path, filePath: activeFile.path, line: 1 },
      )
      .then((res) => {
        if (!cancelled && res?.ok && res.blame) {
          setBlameText(`${res.blame.author} · ${res.blame.summary || res.blame.commit}`);
        } else if (!cancelled) {
          setBlameText(null);
        }
      })
      .catch(() => {
        if (!cancelled) setBlameText(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeFile?.path, activeWorkspace?.path]);

  useEffect(() => {
    if (leftTab !== 'git' || !activeWorkspace?.path || !desktopBridge.isElectron) return;
    void desktopBridge
      .sendIpc<{ readonly ok: boolean; readonly branches?: typeof gitBranches }>(
        IPC_CHANNELS.WORKSPACE_GIT_BRANCHES,
        { workspacePath: activeWorkspace.path },
      )
      .then((res) => {
        if (res?.ok && Array.isArray(res.branches)) setGitBranches(res.branches);
      })
      .catch(() => {});
  }, [activeWorkspace?.path, leftTab]);

  const activeCategory = useMemo(
    () => (activeFile ? classifyFileCategory(getFileBaseName(activeFile.path)) : 'code'),
    [activeFile],
  );

  useEffect(() => {
    if (!activeFile) return;
    const cat = classifyFileCategory(getFileBaseName(activeFile.path));
    setDocViewMode(cat === 'code' || cat === 'json' ? 'code' : 'preview');
    setEditorSelection(null);
  }, [activeFile?.path]);

  const flatWorkspaceFiles = useMemo(() => flattenWorkspaceFiles(fileTree), [fileTree]);

  const outlineSymbols = useMemo(
    () => (activeFile && activeCategory === 'code' ? extractOutlineSymbols(activeFile.content) : []),
    [activeCategory, activeFile],
  );

  const diagnostics = useMemo(() => {
    const local = collectBufferDiagnostics(openFiles);
    return [...projectDiagnostics, ...local].slice(0, 50);
  }, [openFiles, projectDiagnostics]);

  const gitStatusMap = useMemo(() => {
    const map: Record<string, string> = {};
    const changed = workspaceDiff?.files ?? [];
    for (const f of changed) {
      if (f.file) {
        map[f.file] = f.deletions === 0 && f.additions > 0 ? 'A' : 'M';
      }
    }
    return map;
  }, [workspaceDiff]);

  const runProjectDiagnostics = useCallback(async () => {
    if (!activeWorkspace?.path || !desktopBridge.isElectron) return;
    setRunningDiagnostics(true);
    try {
      const res = (await desktopBridge.sendIpc('zavorth:ide:run-diagnostics', {
        workspacePath: activeWorkspace.path,
      })) as {
        readonly ok?: boolean;
        readonly diagnostics?: readonly {
          readonly filePath: string;
          readonly line: number;
          readonly severity: 'error' | 'warning';
          readonly code: string;
          readonly message: string;
        }[];
      } | null;
      if (res?.ok && Array.isArray(res.diagnostics)) {
        setProjectDiagnostics(
          res.diagnostics.map((d, idx) => ({
            id: `tsc-${idx}-${d.filePath}-${d.line}`,
            severity: d.severity,
            filePath: d.filePath,
            fileName: d.filePath.split(/[/\\]/).pop() || d.filePath,
            line: d.line,
            message: `${d.code}: ${d.message}`,
          })),
        );
      }
    } catch (error) { rendererLogger.debug('ignore offline diagnostics errors', error); } finally {
      setRunningDiagnostics(false);
    }
  }, [activeWorkspace?.path]);

  const contentSearchMatches = useMemo<readonly IdeContentSearchMatch[]>(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    const needle = searchCaseSensitive ? q : q.toLowerCase();
    const out: IdeContentSearchMatch[] = [];
    const seen = new Set<string>();

    // 1. Live in-memory matches across all open buffers
    for (const file of openFiles) {
      const lines = file.content.split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const lineText = lines[i] ?? '';
        const haystack = searchCaseSensitive ? lineText : lineText.toLowerCase();
        if (haystack.includes(needle)) {
          const key = `${file.path}:${i + 1}`;
          seen.add(key);
          out.push({
            filePath: file.path,
            fileName: getFileBaseName(file.path),
            line: i + 1,
            preview: lineText.trim().slice(0, 90),
          });
          if (out.length >= 60) return out;
        }
      }
    }

    // 2. Disk workspace grep matches (Electron IPC)
    for (const match of workspaceGrepResults) {
      const pathStr = match.path || '';
      const lineNum = match.line || 1;
      const key = `${pathStr}:${lineNum}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        filePath: pathStr,
        fileName: pathStr.split(/[/\\]/).pop() || pathStr,
        line: lineNum,
        preview: (match.preview || '').trim().slice(0, 90),
      });
      if (out.length >= 60) break;
    }
    return out;
  }, [openFiles, searchCaseSensitive, searchQuery, workspaceGrepResults]);

  const handleOpenContextMenu = useCallback((ev: React.MouseEvent, node: FileTreeNode) => {
    ev.preventDefault();
    ev.stopPropagation();
    setContextMenu({
      x: Math.min(ev.clientX, window.innerWidth - 200),
      y: Math.min(ev.clientY, window.innerHeight - 200),
      path: node.path,
      name: node.name,
      isDir: node.isDirectory,
    });
  }, []);

  const handleCommitRename = useCallback(() => {
    if (!renamingPath) return;
    const nextName = renameValue.trim();
    if (!nextName) {
      setRenamingPath(null);
      return;
    }
    const parts = renamingPath.split('/');
    parts[parts.length - 1] = nextName;
    const nextPath = parts.join('/');
    openFilesStore.set(
      openFilesStore.get().map((f) =>
        f.path === renamingPath ? { ...f, path: nextPath, relativePath: nextPath } : f,
      ),
    );
    if (activeFileStore.get()?.path === renamingPath) {
      selectActiveTab(nextPath);
    }
    setRenamingPath(null);
  }, [renameValue, renamingPath]);

  const createDocumentTab = useCallback((fileName: string, initialContent = '') => {
    const targetPath = fileName.includes('/') ? fileName : `src/${fileName}`;
    openFilesStore.set([
      ...openFilesStore.get(),
      {
        path: targetPath,
        relativePath: targetPath,
        content: initialContent,
        language: targetPath.split('.').pop() || 'plaintext',
        size: initialContent.length,
        isDirty: false,
        diskModifiedExternally: false,
      },
    ]);
    selectActiveTab(targetPath);
  }, []);

  const handleDuplicateFile = useCallback((targetPath: string, targetName: string) => {
    const dot = targetName.lastIndexOf('.');
    const copyName =
      dot > 0
        ? `${targetName.slice(0, dot)}.copy${targetName.slice(dot)}`
        : `${targetName}.copy`;
    const existing = openFilesStore.get().find((f) => f.path === targetPath);
    createDocumentTab(copyName, existing?.content ?? '');
  }, [createDocumentTab]);

  const handleDeleteEntry = useCallback((targetPath: string) => {
    closeFileTab(targetPath);
    if (desktopBridge.isElectron && activeWorkspace?.path) {
      void loadWorkspaceFileTree();
    }
  }, [activeWorkspace?.path]);

  // Load package.json scripts when an Electron workspace is open
  useEffect(() => {
    if (!activeWorkspace?.path || !desktopBridge.isElectron) return;
    let cancelled = false;
    const pkgPath = `${activeWorkspace.path.replace(/[/\\]+$/, '')}/package.json`;
    void desktopBridge
      .readWorkspaceFile({ filePath: pkgPath, rootPath: activeWorkspace.path })
      .then((res) => {
        if (cancelled || !res?.content) return;
        const parsed = JSON.parse(res.content) as { scripts?: Record<string, string> };
        if (parsed?.scripts && typeof parsed.scripts === 'object') {
          setDiskPackageScripts(parsed.scripts);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace?.path]);

  const packageScripts = useMemo<readonly { readonly name: string; readonly cmd: string }[]>(() => {
    const openPkg = openFiles.find((f) => getFileBaseName(f.path) === 'package.json');
    let source: Record<string, string> = { ...diskPackageScripts };
    if (openPkg?.content) {
      try {
        const parsed = JSON.parse(openPkg.content) as { scripts?: Record<string, string> };
        if (parsed?.scripts && typeof parsed.scripts === 'object') {
          source = parsed.scripts;
        }
      } catch (error) { rendererLogger.debug('ignore invalid in-progress package.json edits', error); }
    }
    return Object.entries(source)
      .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
      .slice(0, 14)
      .map(([name, cmd]) => ({ name, cmd }));
  }, [diskPackageScripts, openFiles]);

  const activeSubagents = useMemo(() => {
    const list = sessionSubagentsMap[activeSessionId] ?? [];
    return list.filter((s) => s.status === 'spawning' || s.status === 'waiting_approval');
  }, [activeSessionId, sessionSubagentsMap]);

  const hasOpenedFolder = fileTree.length > 0 && Boolean(activeWorkspace?.path);

  const startResize = useCallback(
    (axis: 'explorer' | 'chat' | 'terminal') => (e: React.MouseEvent) => {
      e.preventDefault();
      setIsResizing(true);
      const startX = e.clientX;
      const startY = e.clientY;
      const initExplorer = explorerWidth;
      const initChat = chatWidth;
      const initTerm = terminalHeight;

      const onMove = (ev: MouseEvent) => {
        if (axis === 'explorer') {
          setExplorerWidth(Math.max(175, Math.min(440, initExplorer + (ev.clientX - startX))));
        } else if (axis === 'chat') {
          setChatWidth(Math.max(310, Math.min(580, initChat - (ev.clientX - startX))));
        } else {
          setTerminalHeight(Math.max(105, Math.min(440, initTerm - (ev.clientY - startY))));
        }
      };

      const onUp = () => {
        setIsResizing(false);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        document.body.style.cursor = '';
      };

      document.body.style.cursor = axis === 'terminal' ? 'row-resize' : 'col-resize';
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [chatWidth, explorerWidth, terminalHeight],
  );

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = createName.trim();
    if (!clean || !creatingKind) return;
    if (creatingKind === 'file') {
      createDocumentTab(clean, '');
    } else {
      void desktopBridge.sendIpc('zavorth:files:create-folder', { path: clean }).catch(() => {});
      void loadWorkspaceFileTree();
    }
    setCreateName('');
    setCreatingKind(null);
  };

  const handleNewScratchFile = () => {
    const name = `Untitled-${openFiles.length + 1}.ts`;
    createDocumentTab(name, '// Press Ctrl+K for inline agent edit, Ctrl+P to quick open, Ctrl+S to save\n');
  };

  const handleAddSelectionToChat = useCallback(
    (sel: EditorSelectionRange) => {
      if (!activeFile) return;
      addComposerQuote({
        text: sel.text,
        sourceTitle: `${getFileBaseName(activeFile.path)} (L${sel.startLine}-${sel.endLine})`,
      });
      setChatOpen(true);
    },
    [activeFile],
  );

  const handleAddSelectionComment = useCallback(
    (sel: EditorSelectionRange, comment: string) => {
      if (!activeFile) return;
      addComposerQuote({
        text: sel.text,
        comment,
        sourceTitle: `${getFileBaseName(activeFile.path)} (L${sel.startLine}-${sel.endLine})`,
      });
      setChatOpen(true);
    },
    [activeFile],
  );

  // Load .zavorthrules if present in workspace
  useEffect(() => {
    if (!activeWorkspace?.path || !desktopBridge.isElectron) return;
    let cancelled = false;
    const rulesPath = `${activeWorkspace.path.replace(/[/\\]+$/, '')}/.zavorthrules`;
    void desktopBridge
      .readWorkspaceFile({ filePath: rulesPath, rootPath: activeWorkspace.path })
      .then((res) => {
        if (!cancelled && res?.content) {
          setProjectRules(res.content);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace?.path]);

  // Stream live Gateway assistant code block responses back into Ctrl+K proposedContent
  useEffect(() => {
    if (!activeCtrlKTargetPath || chatMessages.length === 0) return;
    const last = chatMessages[chatMessages.length - 1];
    if (!last || last.role !== 'assistant' || !last.content) return;
    const fenceMatch = last.content.match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
    if (fenceMatch?.[1]) {
      const code = fenceMatch[1].trimEnd();
      if (code.length > 0) {
        setProposedByPath((prev) => ({
          ...prev,
          [activeCtrlKTargetPath]: code,
        }));
      }
    }
  }, [activeCtrlKTargetPath, chatMessages]);

  const handleInlineEditSubmit = useCallback(
    async (instruction: string, sel: EditorSelectionRange | null) => {
      if (!activeFile) return;
      const targetPath = activeFile.path;
      // Save automatic checkpoint before applying or staging inline agent edits
      setActiveCtrlKTargetPath(targetPath);
      setCheckpointsByPath((prev) => ({
        ...prev,
        [targetPath]: activeFile.content,
      }));

      // Stage preview via FastApplyCoordinator so the Accept / Reject inline diff bar is immediately usable
      const docModel = new DocumentModel({
        id: targetPath,
        path: targetPath,
        name: getFileBaseName(activeFile.path),
        language: activeFile.language,
        content: activeFile.content,
        originalContent: activeFile.content,
      });
      const totalLines = Math.max(1, activeFile.content.split('\n').length);
      const range = sel
        ? { startLine: sel.startLine, endLine: sel.endLine }
        : { startLine: 1, endLine: totalLines };
      const targetSlice = sel ? sel.text : activeFile.content;
      const annotatedPatch = `// [Agent Ctrl+K: ${instruction}]\n${targetSlice}`;
      const result = fastApplyCoordinator.executeFastApply(docModel, {
        filePath: targetPath,
        targetRange: range,
        replacementCode: annotatedPatch,
        actionDescription: instruction,
      });
      setProposedByPath((prev) => ({
        ...prev,
        [targetPath]: result.updatedDocument.currentContent,
      }));
      stageMultiFilePatches([
        {
          batchId: `ctrlk-${Date.now()}`,
          filePath: targetPath,
          originalContent: activeFile.content,
          proposedContent: result.updatedDocument.currentContent,
          description: instruction,
          source: 'ctrl-k',
        },
      ]);

      // Also dispatch full open-file instruction to the connected Gateway session
      const sid = chatSessionId || activeSessionId;
      if (sid) {
        const scope = sel
          ? `[Ctrl+K Inline Edit on ${targetPath} L${sel.startLine}-${sel.endLine}]\n\`\`\`\n${sel.text}\n\`\`\`\nInstruction: ${instruction}`
          : `[Ctrl+K Inline Edit on ${targetPath}]\nInstruction: ${instruction}`;
        await sendMessageToGateway(sid, scope).catch(() => {});
      }
    },
    [activeFile, activeSessionId, chatSessionId],
  );

  const mentionCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: { readonly path: string; readonly name: string }[] = [];
    for (const f of openFiles) {
      if (!seen.has(f.path)) {
        seen.add(f.path);
        list.push({ path: f.path, name: getFileBaseName(f.path) });
      }
    }
    for (const f of flatWorkspaceFiles) {
      if (!seen.has(f.path)) {
        seen.add(f.path);
        list.push({ path: f.path, name: f.name });
      }
    }
    return list.slice(0, 14);
  }, [flatWorkspaceFiles, openFiles]);

  const commandPaletteActions = useMemo<
    readonly { readonly id: string; readonly label: string; readonly shortcut?: string; readonly run: () => void }[]
  >(
    () => [
      {
        id: 'toggle-explorer',
        label: 'View: Toggle Explorer',
        shortcut: 'Ctrl+B',
        run: () => setExplorerOpen((v) => !v),
      },
      {
        id: 'toggle-terminal',
        label: 'View: Toggle Terminal',
        shortcut: 'Ctrl+J',
        run: () => setTerminalOpen((v) => !v),
      },
      {
        id: 'toggle-chat',
        label: 'View: Toggle AI Chat',
        shortcut: 'Ctrl+L',
        run: () => setChatOpen((v) => !v),
      },
      {
        id: 'split-editor',
        label: 'View: Split Editor Right',
        run: () => {
          setSplitBrowserOpen(false);
          setSplitEditorOpen((v) => !v);
        },
      },
      {
        id: 'split-browser',
        label: 'View: Split Live Browser Preview',
        run: () => {
          setSplitEditorOpen(false);
          setSplitBrowserOpen((v) => !v);
        },
      },
      {
        id: 'toggle-diff',
        label: 'View: Toggle Side-by-Side Diff',
        shortcut: 'Ctrl+Shift+D',
        run: () => setDiffReviewOpen((v) => !v),
      },
      {
        id: 'toggle-minimap',
        label: 'Editor: Toggle Minimap',
        run: () => setToggleMinimapSeq((s) => s + 1),
      },
      {
        id: 'format-json',
        label: 'Editor: Format JSON Document',
        run: () => {
          if (!activeFile) return;
          try {
            const formatted = JSON.stringify(JSON.parse(activeFile.content), null, 2);
            updateOpenFileContent(activeFile.path, formatted);
          } catch (error) { rendererLogger.debug('ignore non-JSON buffers', error); }
        },
      },
      {
        id: 'check-ts',
        label: 'TypeScript: Run Project Diagnostics',
        run: () => {
          setBottomTab('problems');
          setTerminalOpen(true);
          void runProjectDiagnostics();
        },
      },
      {
        id: 'new-chat',
        label: 'Chat: New Session',
        run: () => void createNewSession(),
      },
      {
        id: 'exit-ide',
        label: 'Mode: Switch to Chat Mode',
        run: onExitIdeMode,
      },
    ],
    [activeFile, onExitIdeMode, runProjectDiagnostics],
  );

  const isCommandMode = quickOpenQuery.trimStart().startsWith('>');

  const filteredCommands = useMemo(() => {
    if (!isCommandMode) return [];
    const q = quickOpenQuery.trimStart().slice(1).trim().toLowerCase();
    return commandPaletteActions.filter(
      (cmd) => !q || cmd.label.toLowerCase().includes(q),
    );
  }, [commandPaletteActions, isCommandMode, quickOpenQuery]);

  const quickOpenItems = useMemo(() => {
    if (isCommandMode) return [];
    const q = quickOpenQuery.trim().toLowerCase();
    return mentionCandidates.filter(
      (item) => !q || item.name.toLowerCase().includes(q) || item.path.toLowerCase().includes(q),
    );
  }, [isCommandMode, mentionCandidates, quickOpenQuery]);

  const canTogglePreview = activeCategory === 'markdown' || activeCategory === 'json';
  const activeProposed = activeFile ? (proposedByPath[activeFile.path] ?? null) : null;
  const activeCheckpoint = activeFile ? checkpointsByPath[activeFile.path] : undefined;

  return (
    <div
      data-testid="zavorth-ide-workspace"
      className="relative flex h-full w-full min-h-0 overflow-hidden bg-[#111113] text-[#D4D4D8] select-none"
    >
      {/* 1. LEFT COLUMN: CURSOR DARK FILE EXPLORER + SIMPLIFIED OUTLINE */}
      {explorerOpen && (
        <>
          <aside
            data-testid="ide-file-explorer"
            style={{ width: `${explorerWidth}px` }}
            className={`flex h-full shrink-0 flex-col overflow-hidden bg-[#111113] ${
              isResizing ? '' : 'transition-[width] duration-150 ease-out'
            }`}
          >
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.06] px-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLeftTab('files')}
                  title="Explorer"
                  className={`inline-flex size-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    leftTab === 'files'
                      ? 'bg-white/[0.08] text-[#F4F4F5]'
                      : 'text-[#6E6E77] hover:bg-white/[0.04] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconFiles size={15} stroke={1.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('search')}
                  title={t('common.search')}
                  className={`inline-flex size-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    leftTab === 'search'
                      ? 'bg-white/[0.08] text-[#F4F4F5]'
                      : 'text-[#6E6E77] hover:bg-white/[0.04] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconSearch size={15} stroke={1.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('git')}
                  title="Source Control"
                  className={`inline-flex size-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    leftTab === 'git'
                      ? 'bg-white/[0.08] text-[#F4F4F5]'
                      : 'text-[#6E6E77] hover:bg-white/[0.04] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconGitBranch size={15} stroke={1.5} />
                </button>
              </div>
            </div>

            {leftTab === 'git' ? (
              <div data-testid="ide-git-source-control" className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="relative flex h-8 shrink-0 items-center justify-between gap-1.5 border-b border-[#242426] px-2.5 text-[11px]">
                  <button
                    type="button"
                    data-testid="ide-git-branch-btn"
                    onClick={() => setGitBranchesOpen((v) => !v)}
                    className="inline-flex min-w-0 items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10.5px] text-[#D4D4D8] hover:bg-white/[0.06] cursor-pointer"
                  >
                    <IconGitBranch size={11.5} className="shrink-0 text-[#93C5FD]" />
                    <span className="truncate">
                      {gitBranches.find((b) => b.current)?.name || workspaceDiff?.branch || 'main'}
                    </span>
                    <IconChevronDown size={10.5} className="shrink-0 text-[#7A7A82]" />
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      data-testid="ide-git-stage-all-btn"
                      onClick={() => {
                        if (!activeWorkspace?.path) return;
                        void desktopBridge
                          .sendIpc<{ readonly ok: boolean; readonly message: string }>(
                            IPC_CHANNELS.WORKSPACE_GIT_STAGE,
                            { workspacePath: activeWorkspace.path },
                          )
                          .then((res) => setGitNotice(res?.message || null));
                      }}
                      title="Stage All"
                      className="inline-flex h-5 items-center rounded px-1.5 text-[10px] text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] cursor-pointer"
                    >
                      Stage All
                    </button>
                  </div>
                  {gitBranchesOpen && gitBranches.length > 0 && (
                    <div className="absolute left-2 right-2 top-full z-40 mt-1 max-h-[140px] space-y-0.5 overflow-y-auto rounded-lg border border-[#2E2E36] bg-[#18181C] p-1 shadow-xl">
                      {gitBranches.map((br) => (
                        <button
                          key={br.name}
                          type="button"
                          onClick={() => {
                            if (!activeWorkspace?.path) return;
                            void desktopBridge
                              .sendIpc<{ readonly ok: boolean; readonly message: string }>(
                                IPC_CHANNELS.WORKSPACE_GIT_CHECKOUT,
                                { workspacePath: activeWorkspace.path, branch: br.name },
                              )
                              .then((res) => {
                                setGitNotice(res?.message || null);
                                setGitBranchesOpen(false);
                              });
                          }}
                          className={`flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-[10.5px] cursor-pointer ${
                            br.current ? 'bg-[#3B82F6]/20 text-[#93C5FD]' : 'text-[#A1A1AA] hover:bg-white/[0.06]'
                          }`}
                        >
                          <span className="truncate">{br.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {gitNotice && (
                  <div className="shrink-0 truncate border-b border-[#242426] bg-[#18181B] px-2.5 py-1 text-[10px] text-[#93C5FD]">
                    {gitNotice}
                  </div>
                )}
                <div className="min-h-0 flex-1 overflow-hidden">
                  <ChangesPane />
                </div>
              </div>
            ) : leftTab === 'search' ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2 p-2.5">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    data-testid="ide-global-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search in all files (Ctrl+Shift+F)..."
                    className="h-7 min-w-0 flex-1 rounded-[5px] border border-[#2A2A2E] bg-[#1A1A1D] px-2 text-[12px] text-[#E4E4E7] placeholder:text-[#6E6E77] focus:border-[#3B82F6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setSearchCaseSensitive((v) => !v)}
                    title="Match Case"
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] border font-mono text-[11px] transition-colors cursor-pointer ${
                      searchCaseSensitive
                        ? 'border-[#3B82F6] bg-[#3B82F6]/20 text-[#93C5FD]'
                        : 'border-[#2A2A2E] bg-[#1A1A1D] text-[#7A7A82] hover:text-[#E4E4E7]'
                    }`}
                  >
                    Aa
                  </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto text-[11.5px] text-[#8E8E96]">
                  {searchQuery.trim() ? (
                    <>
                      {indexedSymbols.length > 0 && (
                        <div className="mb-2 border-b border-[#242426] pb-1.5">
                          <div className="px-1 pb-1 font-mono text-[10px] uppercase tracking-wider text-[#93C5FD]">
                            @codebase ({indexedSymbols.length})
                          </div>
                          {indexedSymbols.map((sym) => (
                            <button
                              key={`${sym.filePath}:${sym.line}:${sym.name}`}
                              type="button"
                              onClick={() => {
                                const openMatch = openFiles.find((f) => f.path === sym.filePath);
                                if (openMatch) selectActiveTab(openMatch.path);
                                else void openFileInEditor({ path: sym.filePath });
                                setJumpToLineRequest({ line: sym.line, seq: Date.now() });
                              }}
                              className="flex w-full items-center justify-between gap-1.5 rounded px-1.5 py-0.5 text-left hover:bg-[#1E1E22] cursor-pointer"
                            >
                              <span className="truncate text-[#E4E4E7]">
                                <span className="mr-1 font-mono text-[9.5px] text-[#60A5FA]">{sym.kind}</span>
                                {sym.name}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-[#6E6E77]">
                                :{sym.line}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {contentSearchMatches.length === 0 ? (
                        <div className="px-1 py-3 text-center text-[11px] text-[#5A5A62]">
                          {t('files.grepEmpty')}
                        </div>
                      ) : (
                      <div className="space-y-0.5">
                        <div className="px-1 pb-1 text-[10px] uppercase tracking-wider text-[#6E6E77]">
                          {contentSearchMatches.length} match{contentSearchMatches.length === 1 ? '' : 'es'}
                        </div>
                        {contentSearchMatches.map((m) => (
                          <button
                            key={`${m.filePath}:${m.line}`}
                            type="button"
                            onClick={() => {
                              const openMatch = openFiles.find((f) => f.path === m.filePath);
                              if (openMatch) selectActiveTab(openMatch.path);
                              else void openFileInEditor({ path: m.filePath });
                              setJumpToLineRequest({ line: m.line, seq: Date.now() });
                            }}
                            className="flex w-full flex-col gap-0.5 rounded px-1.5 py-1 text-left hover:bg-[#1E1E22] cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="flex min-w-0 items-center gap-1 text-[#D4D4D8]">
                                <IdeFileGlyph fileName={m.fileName} />
                                <span className="truncate font-medium">{m.fileName}</span>
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-[#6E6E77]">
                                :{m.line}
                              </span>
                            </div>
                            <span className="truncate font-mono text-[10.5px] text-[#7A7A82]">
                              {m.preview}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    </>
                  ) : (
                    flatWorkspaceFiles.map((n) => (
                      <button
                        key={n.path}
                        type="button"
                        onClick={() => void openFileInEditor({ path: n.path })}
                        className="flex h-6 w-full items-center gap-1.5 rounded px-1.5 text-left text-[#B4B4BC] hover:bg-[#1E1E22] hover:text-[#F4F4F5] cursor-pointer"
                      >
                        <IdeFileGlyph fileName={n.name} />
                        <span className="truncate">{n.name}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* 1. Native Cursor-style Collapsible OPEN EDITORS Section */}
                {openFiles.length > 0 && (
                  <div className="shrink-0 border-b border-[#242426]">
                    <button
                      type="button"
                      onClick={() => setOpenEditorsOpen((v) => !v)}
                      className="flex h-7 w-full items-center justify-between px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#7A7A82] hover:text-[#D4D4D8] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1">
                        {openEditorsOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
                        <span>Open Editors</span>
                      </span>
                      <span className="font-mono text-[10px] font-normal text-[#5A5A62]">
                        {openFiles.length}
                      </span>
                    </button>
                    {openEditorsOpen && (
                      <div className="max-h-[148px] overflow-y-auto pb-1">
                        {openFiles.map((f) => {
                          const isActive = activeFile?.path === f.path;
                          const fName = getFileBaseName(f.path);
                          return (
                            <div
                              key={f.path}
                              onClick={() => selectActiveTab(f.path)}
                              onContextMenu={(ev) =>
                                handleOpenContextMenu(ev, {
                                  name: fName,
                                  path: f.path,
                                  relativePath: f.relativePath,
                                  isDirectory: false,
                                })
                              }
                              className={`group flex h-[24px] w-full items-center justify-between gap-1.5 pl-3 pr-2 text-[12px] transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-[#26262B] text-[#F4F4F5]'
                                  : 'text-[#B4B4BC] hover:bg-[#1E1E22] hover:text-[#E4E4E7]'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                <IdeFileGlyph fileName={fName} />
                                <span className="truncate">{fName}</span>
                              </span>
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  closeFileTab(f.path);
                                }}
                                className="inline-flex size-4 shrink-0 items-center justify-center rounded text-[#7A7A82] opacity-0 group-hover:opacity-100 hover:bg-white/[0.1] hover:text-[#F4F4F5] cursor-pointer"
                                aria-label={`Close ${fName}`}
                              >
                                <IconX size={10.5} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Workspace Folder Header with Clean Hover Actions (Cursor / VS Code style) */}
                <div className="group flex h-7 shrink-0 items-center justify-between px-3 text-[11px] font-medium text-[#8E8E96]">
                  <span className="truncate">
                    {hasOpenedFolder ? activeWorkspace?.name : 'Workspace'}
                  </span>
                  <div className="flex items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => setCreatingKind('file')}
                      title="New File"
                      className="inline-flex size-5 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.07] hover:text-[#E4E4E7] cursor-pointer"
                    >
                      <IconFilePlus size={13} stroke={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreatingKind('folder')}
                      title="New Folder"
                      className="inline-flex size-5 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.07] hover:text-[#E4E4E7] cursor-pointer"
                    >
                      <IconFolderPlus size={13} stroke={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTreeFilterOpen((v) => !v)}
                      title={t('workspace.files.filter')}
                      className={`inline-flex size-5 items-center justify-center rounded cursor-pointer ${
                        treeFilterOpen || treeFilter
                          ? 'bg-white/[0.08] text-[#E4E4E7]'
                          : 'text-[#7A7A82] hover:bg-white/[0.07] hover:text-[#E4E4E7]'
                      }`}
                    >
                      <IconSearch size={12.5} stroke={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadWorkspaceFileTree()}
                      title={t('instructions.refresh')}
                      className="inline-flex size-5 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.07] hover:text-[#E4E4E7] cursor-pointer"
                    >
                      <IconRefresh size={12.5} stroke={1.5} />
                    </button>
                  </div>
                </div>

                {fileTree.length > 0 && (treeFilterOpen || treeFilter.length > 0) && (
                  <div className="px-2 pb-1">
                    <input
                      type="text"
                      autoFocus
                      value={treeFilter}
                      onChange={(e) => setTreeFilter(e.target.value)}
                      placeholder={t('workspace.files.filter')}
                      className="h-6 w-full rounded border border-white/[0.08] bg-[#18181B] px-2 text-[11px] text-[#D4D4D8] placeholder:text-[#5A5A62] focus:border-[#3B82F6] focus:outline-none"
                    />
                  </div>
                )}

                {creatingKind && (
                  <form onSubmit={(e) => void handleCreateEntry(e)} className="px-2.5 pb-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={createName}
                      onChange={(e) => setCreateName(e.target.value)}
                      onBlur={() => setCreatingKind(null)}
                      placeholder={creatingKind === 'file' ? 'notes.md or app.ts' : 'folder-name'}
                      className="h-6 w-full rounded-[4px] border border-[#3B82F6] bg-[#181818] px-2 text-[12px] text-[#F4F4F5] focus:outline-none"
                    />
                  </form>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto py-0.5">
                  {fileTree.length === 0 ? (
                    <div className="flex flex-col gap-3 px-3.5 py-2.5 text-[12px] text-[#8E8E96]">
                      <p className="leading-[1.45] text-[#85858D]">
                        You have not yet opened a folder.
                      </p>
                      <button
                        type="button"
                        onClick={() => void promptOpenProjectFolder()}
                        className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[5px] bg-[#2563EB] px-3 text-[12px] font-medium text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
                      >
                        <IconFolderOpen size={13.5} stroke={1.7} />
                        <span>{t('sidebar.openFolder')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleNewScratchFile}
                        className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[5px] border border-[#2A2A2E] bg-[#1C1C1F] px-3 text-[12px] text-[#C4C4CC] transition-colors hover:bg-[#232327] hover:text-white cursor-pointer"
                      >
                        <IconFilePlus size={13.5} stroke={1.6} />
                        <span>New File</span>
                      </button>
                    </div>
                  ) : (
                    fileTree.map((node) => (
                      <IdeTreeRow
                        key={node.path}
                        node={node}
                        depth={0}
                        activePath={activeFile?.path ?? null}
                        gitStatusMap={gitStatusMap}
                        filterText={treeFilter}
                        renamingPath={renamingPath}
                        renameValue={renameValue}
                        onRenameValueChange={setRenameValue}
                        onCommitRename={handleCommitRename}
                        onCancelRename={() => setRenamingPath(null)}
                        onContextMenu={handleOpenContextMenu}
                        onSelectFile={(p) => void openFileInEditor({ path: p })}
                      />
                    ))
                  )}
                </div>

                {/* Simplified Symbol Outline */}
                <div className="shrink-0 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setOutlineOpen((v) => !v)}
                    className="flex h-7 w-full items-center gap-1 px-2.5 text-[11px] font-medium text-[#7A7A82] hover:text-[#D4D4D8] transition-colors cursor-pointer"
                  >
                    {outlineOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
                    <span>Outline</span>
                  </button>
                  {outlineOpen && (
                    <div className="max-h-[136px] overflow-y-auto pb-1.5">
                      {outlineSymbols.length === 0 ? (
                        <div className="px-4 py-1 text-[11px] text-[#5A5A62]">No symbols</div>
                      ) : (
                        outlineSymbols.map((sym) => (
                          <button
                            key={`${sym.line}-${sym.name}`}
                            type="button"
                            onClick={() => setJumpToLineRequest({ line: sym.line, seq: Date.now() })}
                            className="group flex h-[22px] w-full items-center justify-between gap-2 px-3.5 text-left text-[11.5px] text-[#A1A1AA] hover:bg-[#1E1E22] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="size-1 shrink-0 rounded-full bg-[#52525B] group-hover:bg-[#93C5FD]" />
                              <span className="truncate">{sym.name}</span>
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-[#52525A] group-hover:text-[#8E8E96]">
                              {sym.line}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>

          <div
            role="separator"
            aria-orientation="vertical"
            data-testid="ide-resize-explorer"
            onMouseDown={startResize('explorer')}
            className="group relative z-20 -ml-[3px] -mr-[3px] flex w-[7px] shrink-0 cursor-col-resize justify-center select-none"
          >
            <div className="h-full w-px bg-[#242426] transition-colors group-hover:w-[2px] group-hover:bg-[#3B82F6] group-active:w-[2px] group-active:bg-[#3B82F6]" />
          </div>
        </>
      )}

      {/* 2. CENTER COLUMN: UNIVERSAL MULTI-FORMAT EDITOR + CHECKPOINTS + REAL DIAGNOSTICS & TERMINAL */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#161618]">
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#111113]">
          <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto">
            {openFiles.map((tab) => {
              const isActive = activeFile?.path === tab.path;
              const tabName = getFileBaseName(tab.path);
              return (
                <div
                  key={tab.path}
                  {...middleClickHandlers(() => closeFileTab(tab.path))}
                  onClick={() => selectActiveTab(tab.path)}
                  className={`group flex h-full shrink-0 items-center gap-1.5 border-r border-white/[0.05] pl-3 pr-2 text-[12px] transition-colors cursor-pointer ${
                    isActive
                      ? 'border-t-2 border-t-[#E4E4E7]/80 bg-[#161618] text-[#F4F4F5]'
                      : 'border-t-2 border-t-transparent bg-[#111113] text-[#7A7A82] hover:bg-white/[0.03] hover:text-[#CCCCCC]'
                  }`}
                >
                  <IdeFileGlyph fileName={tabName} />
                  <span className="max-w-[160px] truncate">{tabName}</span>
                  {(proposedByPath[tab.path] !== undefined || activeSubagents.some((s) => s.role?.includes(tabName))) && (
                    <span
                      title="Agent active / pending edit"
                      className="size-1.5 shrink-0 rounded-full bg-[#60A5FA] animate-pulse"
                    />
                  )}
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      closeFileTab(tab.path);
                    }}
                    className="relative ml-0.5 inline-flex size-4 items-center justify-center rounded hover:bg-white/[0.1] cursor-pointer"
                    aria-label={`Close ${tabName}`}
                  >
                    {tab.isDirty ? (
                      <>
                        <span className="size-1.5 rounded-full bg-[#CCCCCC] group-hover:hidden" />
                        <IconX size={11} className="hidden text-[#A1A1AA] group-hover:block" />
                      </>
                    ) : (
                      <IconX
                        size={11}
                        className={`text-[#85858D] transition-opacity ${
                          isActive ? 'opacity-70 group-hover:opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      />
                    )}
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              data-testid="ide-new-scratch-tab"
              onClick={handleNewScratchFile}
              title="New File"
              className="inline-flex h-full w-8 shrink-0 items-center justify-center text-[#7A7A82] hover:bg-white/[0.04] hover:text-[#E4E4E7] transition-colors cursor-pointer"
            >
              <IconPlus size={13.5} />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1 px-2">
            {activeCheckpoint !== undefined && activeFile && (
              <button
                type="button"
                data-testid="ide-restore-checkpoint-btn"
                onClick={() => {
                  updateOpenFileContent(activeFile.path, activeCheckpoint);
                  setProposedByPath((prev) => {
                    const next = { ...prev };
                    delete next[activeFile.path];
                    return next;
                  });
                  setCheckpointsByPath((prev) => {
                    const next = { ...prev };
                    delete next[activeFile.path];
                    return next;
                  });
                }}
                title="Restore pre-agent checkpoint"
                className="mr-1 inline-flex h-6 items-center gap-1 rounded-[5px] border border-[#2A2A2E] bg-[#1A1A1D] px-2 text-[10.5px] text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
              >
                <IconArrowBackUp size={11.5} />
                <span>{t('chat.checkpoint.restore')}</span>
              </button>
            )}

            {canTogglePreview && activeFile && (
              <div className="mr-1 flex items-center rounded-[5px] border border-[#2A2A2E] bg-[#18181B] p-0.5 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setDocViewMode('code')}
                  className={`inline-flex h-5 items-center gap-1 rounded px-2 transition-colors cursor-pointer ${
                    docViewMode === 'code' ? 'bg-white/[0.1] text-[#F4F4F5]' : 'text-[#85858D] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconCode size={11} />
                  <span>{t('team.code')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDocViewMode('preview')}
                  className={`inline-flex h-5 items-center gap-1 rounded px-2 transition-colors cursor-pointer ${
                    docViewMode === 'preview' ? 'bg-white/[0.1] text-[#F4F4F5]' : 'text-[#85858D] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconEye size={11} />
                  <span>{t('files.modePreview')}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              data-testid="ide-quick-open-btn"
              onClick={() => setQuickOpenOpen(true)}
              title="Quick Open (Ctrl+P)"
              className="inline-flex size-6 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#D4D4D8] transition-colors cursor-pointer"
            >
              <IconSearch size={13.5} stroke={1.6} />
            </button>

            {activeFile && (
              <div className="relative">
                <button
                  type="button"
                  data-testid="ide-local-history-btn"
                  onClick={() => setHistoryOpen((v) => !v)}
                  title="Local History"
                  className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                    historyOpen
                      ? 'bg-white/[0.08] text-[#93C5FD]'
                      : 'text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconHistory size={13.5} stroke={1.5} />
                </button>
                {historyOpen && (
                  <div
                    data-testid="ide-local-history-popover"
                    className="absolute right-0 top-full z-50 mt-1.5 w-[260px] rounded-lg border border-white/[0.1] bg-[#18181C]/95 p-2 text-[11px] shadow-2xl backdrop-blur-xl"
                  >
                    <div className="mb-1.5 flex items-center justify-between px-1">
                      <span className="font-medium text-[#E4E4E7]">Timeline</span>
                      <button
                        type="button"
                        onClick={() => setHistoryOpen(false)}
                        className="text-[#7A7A82] hover:text-white cursor-pointer"
                        aria-label={t('action.close')}
                      >
                        <IconX size={12} />
                      </button>
                    </div>
                    {(localHistoryByPath[activeFile.path] ?? []).length === 0 ? (
                      <div className="px-1 py-2 text-[#6E6E77]">Save (Ctrl+S) to record snapshots.</div>
                    ) : (
                      <div className="max-h-[160px] space-y-1 overflow-y-auto">
                        {(localHistoryByPath[activeFile.path] ?? []).map((snap) => (
                          <div
                            key={snap.id}
                            className="flex items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-white/[0.05]"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[#D4D4D8]">{snap.label}</div>
                              <div className="font-mono text-[9.5px] text-[#6E6E77]">
                                {new Date(snap.savedAt).toLocaleTimeString()}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                updateOpenFileContent(activeFile.path, snap.content);
                                setHistoryOpen(false);
                              }}
                              className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-[#E4E4E7] hover:bg-white/[0.14] cursor-pointer"
                            >
                              {t('chat.checkpoint.restore')}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeSubagents.length > 0 && (
              <span
                data-testid="ide-swarm-radar-pill"
                title="Active Swarm & Agent file activity"
                className="inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10.5px] text-[#93C5FD]"
              >
                <IconRadar2 size={11.5} className="animate-spin" />
                <span>{activeSubagents.length}</span>
              </span>
            )}

            {(activeProposed !== null || activeFile?.isDirty) && activeFile && (
              <button
                type="button"
                data-testid="ide-diff-review-btn"
                onClick={() => setDiffReviewOpen((v) => !v)}
                className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                  diffReviewOpen
                    ? 'bg-white/[0.08] text-[#93C5FD]'
                    : 'text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#D4D4D8]'
                }`}
                title="Side-by-Side Diff View (Ctrl+Shift+D)"
              >
                <IconGitCompare size={14} stroke={1.6} />
              </button>
            )}

            {hasOpenedFolder && (
              <div className="relative">
                <button
                  type="button"
                  data-testid="ide-worktrees-btn"
                  onClick={() => setWorktreesOpen((v) => !v)}
                  className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                    worktreesOpen
                      ? 'bg-white/[0.08] text-[#93C5FD]'
                      : 'text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#D4D4D8]'
                  }`}
                  title="Git Worktrees"
                >
                  <IconGitBranch size={14} stroke={1.6} />
                </button>
                {worktreesOpen && (
                  <div
                    data-testid="ide-worktrees-popover"
                    className="absolute right-0 top-full z-50 mt-1.5 w-[290px] rounded-lg border border-[#2E2E36] bg-[#18181B] p-2.5 text-[11.5px] shadow-2xl"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#CCCCCC]">
                        Git Worktrees
                      </span>
                      <button
                        type="button"
                        onClick={() => setWorktreesOpen(false)}
                        className="text-[#7A7A82] hover:text-[#F4F4F5] cursor-pointer"
                        aria-label={t('action.close')}
                      >
                        <IconX size={12} />
                      </button>
                    </div>
                    <form
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        if (!activeWorkspace?.path || !newWorktreeBranch.trim()) return;
                        void desktopBridge
                          .sendIpc<{ readonly ok: boolean; readonly message: string; readonly worktrees?: typeof worktrees }>(
                            IPC_CHANNELS.WORKSPACE_WORKTREE_CREATE,
                            { workspacePath: activeWorkspace.path, branch: newWorktreeBranch.trim() },
                          )
                          .then((res) => {
                            setWorktreeNotice(res?.message || null);
                            if (Array.isArray(res?.worktrees)) setWorktrees(res.worktrees);
                            if (res?.ok) setNewWorktreeBranch('');
                          });
                      }}
                      className="mb-2 flex items-center gap-1"
                    >
                      <input
                        type="text"
                        value={newWorktreeBranch}
                        onChange={(e) => setNewWorktreeBranch(e.target.value)}
                        placeholder="agent/task-branch"
                        className="h-6 min-w-0 flex-1 rounded border border-[#2A2A2E] bg-[#111113] px-2 text-[11px] text-[#E4E4E7] focus:border-[#3B82F6] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-6 rounded bg-[#E4E4E7] px-2 text-[10.5px] font-medium text-[#141414] cursor-pointer"
                      >
                        {t('action.add')}
                      </button>
                    </form>
                    {worktreeNotice && (
                      <div className="mb-2 truncate rounded bg-[#222226] px-2 py-1 text-[10.5px] text-[#93C5FD]">
                        {worktreeNotice}
                      </div>
                    )}
                    <div className="max-h-[150px] space-y-1 overflow-y-auto">
                      {worktrees.map((wt) => (
                        <div
                          key={wt.path}
                          className="flex items-center justify-between gap-1.5 rounded border border-[#242426] bg-[#141414] px-2 py-1"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-mono text-[11px] text-[#E4E4E7]">{wt.branch}</div>
                            <div className="truncate text-[9.5px] text-[#6E6E77]">{wt.head}</div>
                          </div>
                          {!wt.isMain && (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!activeWorkspace?.path) return;
                                  void desktopBridge
                                    .sendIpc<{ readonly ok: boolean; readonly message: string; readonly worktrees?: typeof worktrees }>(
                                      IPC_CHANNELS.WORKSPACE_WORKTREE_MERGE,
                                      { workspacePath: activeWorkspace.path, branch: wt.branch },
                                    )
                                    .then((res) => {
                                      setWorktreeNotice(res?.message || null);
                                      if (Array.isArray(res?.worktrees)) setWorktrees(res.worktrees);
                                    });
                                }}
                                className="rounded bg-[#222226] px-1.5 py-0.5 text-[10px] text-[#34D399] hover:bg-[#2A2A2E] cursor-pointer"
                              >
                                {t('action.apply')}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!activeWorkspace?.path) return;
                                  void desktopBridge
                                    .sendIpc<{ readonly ok: boolean; readonly message: string; readonly worktrees?: typeof worktrees }>(
                                      IPC_CHANNELS.WORKSPACE_WORKTREE_REMOVE,
                                      { workspacePath: activeWorkspace.path, worktreePath: wt.path, branch: wt.branch },
                                    )
                                    .then((res) => {
                                      setWorktreeNotice(res?.message || null);
                                      if (Array.isArray(res?.worktrees)) setWorktrees(res.worktrees);
                                    });
                                }}
                                className="rounded bg-[#222226] px-1.5 py-0.5 text-[10px] text-[#F87171] hover:bg-[#2A2A2E] cursor-pointer"
                              >
                                <IconX size={10} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              data-testid="ide-split-editor-btn"
              onClick={() => {
                setSplitBrowserOpen(false);
                setSplitEditorOpen((v) => !v);
              }}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                splitEditorOpen ? 'text-[#E4E4E7] bg-white/[0.07]' : 'text-[#7A7A82] hover:text-[#D4D4D8]'
              }`}
              title="Split Editor Right"
            >
              <IconLayoutColumns size={14} stroke={1.5} />
            </button>
            <button
              type="button"
              data-testid="ide-split-browser-btn"
              onClick={() => {
                setSplitEditorOpen(false);
                setSplitBrowserOpen((v) => !v);
              }}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                splitBrowserOpen ? 'text-[#93C5FD] bg-[#3B82F6]/15' : 'text-[#7A7A82] hover:text-[#D4D4D8]'
              }`}
              title="Split Live Browser Preview (localhost)"
            >
              <IconWorld size={14} stroke={1.5} />
            </button>
            <span className="mx-1 h-3.5 w-px bg-white/[0.08]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setExplorerOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                explorerOpen ? 'text-[#E4E4E7] bg-white/[0.07]' : 'text-[#7A7A82] hover:text-[#D4D4D8]'
              }`}
              title="Toggle Explorer (Ctrl+B)"
            >
              <IconLayoutSidebar size={14} stroke={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setTerminalOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                terminalOpen ? 'text-[#E4E4E7] bg-white/[0.07]' : 'text-[#7A7A82] hover:text-[#D4D4D8]'
              }`}
              title="Toggle Terminal (Ctrl+J)"
            >
              <IconLayoutBottombar size={14} stroke={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                chatOpen ? 'text-[#E4E4E7] bg-white/[0.07]' : 'text-[#7A7A82] hover:text-[#D4D4D8]'
              }`}
              title="Toggle AI Sidebar (Ctrl+L)"
            >
              <IconLayoutSidebarRight size={14} stroke={1.5} />
            </button>
          </div>
        </div>

        {/* Multi-File Agent Patch Queue Review Bar (shown when 2+ files are staged or a batch can be restored) */}
        {(stagedPatches.length > 1 || appliedBatches.length > 0) && (
          <div
            data-testid="ide-multifile-patch-bar"
            className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-[#242426] bg-[#141418] px-3 text-[11px]"
          >
            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
              <IconSparkles size={12} className="shrink-0 text-[#60A5FA]" />
              {stagedPatches.map((patch) => (
                <div
                  key={patch.id}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-[#2A2A2E] bg-[#1C1C21] px-1.5 py-0.5"
                >
                  <button
                    type="button"
                    onClick={() => void openFileInEditor({ path: patch.filePath })}
                    className="max-w-[110px] truncate text-[#D4D4D8] hover:text-white cursor-pointer"
                  >
                    {getFileBaseName(patch.filePath)}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      acceptStagedPatch(patch.filePath, updateOpenFileContent);
                      setProposedByPath((prev) => {
                        const next = { ...prev };
                        delete next[patch.filePath];
                        return next;
                      });
                    }}
                    className="inline-flex items-center text-[#34D399] hover:opacity-80 cursor-pointer"
                    aria-label={t('action.approve')}
                  >
                    <IconCheck size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      rejectStagedPatch(patch.filePath);
                      setProposedByPath((prev) => {
                        const next = { ...prev };
                        delete next[patch.filePath];
                        return next;
                      });
                    }}
                    className="inline-flex items-center text-[#F87171] hover:opacity-80 cursor-pointer"
                    aria-label={t('action.deny')}
                  >
                    <IconX size={11} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {stagedPatches.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      acceptAllStagedPatches(updateOpenFileContent);
                      setProposedByPath({});
                    }}
                    className="rounded bg-[#E4E4E7] px-2 py-0.5 text-[10.5px] font-medium text-[#141414] hover:opacity-90 cursor-pointer"
                  >
                    {t('action.approve')} ({stagedPatches.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      rejectAllStagedPatches();
                      setProposedByPath({});
                    }}
                    className="rounded border border-[#2E2E36] px-2 py-0.5 text-[10.5px] text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    {t('action.deny')}
                  </button>
                </>
              )}
              {appliedBatches.length > 0 && (
                <button
                  type="button"
                  onClick={() => rollbackLastAppliedBatch(updateOpenFileContent)}
                  className="inline-flex items-center gap-1 rounded border border-[#2E2E36] px-2 py-0.5 text-[10.5px] text-[#93C5FD] hover:bg-white/[0.06] cursor-pointer"
                >
                  <IconArrowBackUp size={11} />
                  <span>{t('chat.checkpoint.restore')}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Center Universal Workspace Canvas (supports Split Editor side-by-side) */}
        <div className="min-h-0 flex-1 flex overflow-hidden">
          <div className="min-w-0 flex-1 overflow-hidden">
          {activeFile ? (
            diffReviewOpen ? (
              <IdeSplitDiffViewer
                filePath={activeFile.path}
                originalContent={activeProposed ? activeFile.content : (checkpointsByPath[activeFile.path] ?? '')}
                modifiedContent={activeProposed ?? activeFile.content}
                originalLabel={activeProposed ? 'Current Buffer' : 'Saved / HEAD'}
                modifiedLabel={activeProposed ? 'Agent Proposed' : 'Working Tree'}
                onApplyContent={
                  activeProposed
                    ? (nextText) => {
                        updateOpenFileContent(activeFile.path, nextText);
                      }
                    : undefined
                }
                onAccept={
                  activeProposed
                    ? () => {
                        updateOpenFileContent(activeFile.path, activeProposed);
                        setProposedByPath((prev) => {
                          const next = { ...prev };
                          delete next[activeFile.path];
                          return next;
                        });
                        setDiffReviewOpen(false);
                      }
                    : undefined
                }
                onReject={
                  activeProposed
                    ? () => {
                        setProposedByPath((prev) => {
                          const next = { ...prev };
                          delete next[activeFile.path];
                          return next;
                        });
                        setDiffReviewOpen(false);
                      }
                    : undefined
                }
                onClose={() => setDiffReviewOpen(false)}
              />
            ) : activeCategory === 'markdown' && docViewMode === 'preview' ? (
              <StudioMarkdownViewer
                content={activeFile.content}
                onChange={(next) => updateOpenFileContent(activeFile.path, next)}
              />
            ) : activeCategory === 'json' && docViewMode === 'preview' ? (
              <StudioJsonViewer
                content={activeFile.content}
                onChange={(next) => updateOpenFileContent(activeFile.path, next)}
              />
            ) : activeCategory === 'spreadsheet' ? (
              <StudioSpreadsheetViewer fileName={getFileBaseName(activeFile.path)} content={activeFile.content} />
            ) : activeCategory === 'pdf' ? (
              <StudioPdfViewer fileName={getFileBaseName(activeFile.path)} content={activeFile.content} />
            ) : activeCategory === 'epub' ? (
              <StudioEpubViewer fileName={getFileBaseName(activeFile.path)} rawTextFallback={activeFile.content} />
            ) : activeCategory === 'office' ? (
              <StudioOfficeViewer
                fileName={getFileBaseName(activeFile.path)}
                filePath={activeFile.path}
                content={activeFile.content}
              />
            ) : activeCategory === 'media' ? (
              <StudioMediaViewer fileName={getFileBaseName(activeFile.path)} content={activeFile.content} />
            ) : (
              <ZavorthCodeEditor
                filePath={activeFile.path}
                value={activeFile.content}
                proposedContent={activeProposed}
                toggleMinimapSeq={toggleMinimapSeq}
                diagnostics={diagnostics
                  .filter((d) => d.filePath === activeFile.path || d.fileName === getFileBaseName(activeFile.path))
                  .map((d) => ({ line: d.line, severity: d.severity, message: d.message }))}
                jumpToLineRequest={jumpToLineRequest}
                onSelectionChange={setEditorSelection}
                onAddSelectionToChat={handleAddSelectionToChat}
                onAddSelectionComment={handleAddSelectionComment}
                onInlineEditSubmit={handleInlineEditSubmit}
                onCodeLensAction={(action, symbolName, lineNum) => {
                  const verb =
                    action === 'tests'
                      ? `Write unit tests for \`${symbolName}\``
                      : `Explain \`${symbolName}\` and suggest improvements`;
                  injectComposerContext(`${verb} (${activeFile.path}:${lineNum})`);
                  setChatOpen(true);
                }}
                onOpenDiffView={() => setDiffReviewOpen(true)}
                onGoToDefinition={(line, col) => void handleLspGoToDefinition(line, col)}
                onHoverInfo={handleLspHoverInfo}
                onRequestCompletions={handleLspCompletions}
                onFindReferences={(line, col) => void handleLspFindReferences(line, col)}
                onRenameSymbol={handleLspRenameSymbol}
                onQuickFixDiagnostic={(diag) => {
                  injectComposerContext(`Fix ${diag.severity} on ${activeFile.path}:${diag.line}: ${diag.message}`);
                  setChatOpen(true);
                }}
                hideInlineDiffBar={stagedPatches.length > 1}
                blameText={blameText}
                breakpoints={breakpointsByPath[activeFile.path] ?? []}
                onToggleBreakpoint={(lineNum) => {
                  setBreakpointsByPath((prev) => {
                    const current = prev[activeFile.path] ?? [];
                    const exists = current.includes(lineNum);
                    const next = exists ? current.filter((n) => n !== lineNum) : [...current, lineNum].sort((a, b) => a - b);
                    return { ...prev, [activeFile.path]: next };
                  });
                }}
                onAcceptProposed={(accepted) => {
                  updateOpenFileContent(activeFile.path, accepted);
                  setProposedByPath((prev) => {
                    const next = { ...prev };
                    delete next[activeFile.path];
                    return next;
                  });
                  if (autoVerifyLoop) {
                    void runProjectDiagnostics();
                  }
                }}
                onRejectProposed={() => {
                  setProposedByPath((prev) => {
                    const next = { ...prev };
                    delete next[activeFile.path];
                    return next;
                  });
                }}
                onChange={(next) => updateOpenFileContent(activeFile.path, next)}
                onSave={() => void handleFormatAndSave()}
              />
            )
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-6 px-6 text-center bg-[#181818]">
              <div className="flex size-12 items-center justify-center rounded-xl border border-[#2A2A2E] bg-[#1E1E22] text-[#6E6E77]">
                <IconCode size={24} stroke={1.4} />
              </div>
              <div className="flex w-full max-w-[240px] flex-col gap-1 text-[12px] text-[#85858D]">
                <button
                  type="button"
                  onClick={() => setQuickOpenOpen(true)}
                  className="flex items-center justify-between rounded-[5px] px-2.5 py-1.5 hover:bg-white/[0.04] hover:text-[#E4E4E7] cursor-pointer"
                >
                  <span>Quick Open File</span>
                  <kbd className="rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#9E9EA6]">
                    Ctrl+P
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={handleNewScratchFile}
                  className="flex items-center justify-between rounded-[5px] px-2.5 py-1.5 hover:bg-white/[0.04] hover:text-[#E4E4E7] cursor-pointer"
                >
                  <span>New File</span>
                  <kbd className="rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#9E9EA6]">
                    Ctrl+N
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={() => void promptOpenProjectFolder()}
                  className="flex items-center justify-between rounded-[5px] px-2.5 py-1.5 hover:bg-white/[0.04] hover:text-[#E4E4E7] cursor-pointer"
                >
                  <span>{t('sidebar.openFolder')}</span>
                  <kbd className="rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#9E9EA6]">
                    Ctrl+O
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={onExitIdeMode}
                  className="flex items-center justify-between rounded-[5px] px-2.5 py-1.5 hover:bg-white/[0.04] hover:text-[#E4E4E7] cursor-pointer"
                >
                  <span>Chat Mode</span>
                  <kbd className="rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#9E9EA6]">
                    {t('common.chat')}
                  </kbd>
                </button>
              </div>
            </div>
          )}
          </div>

          {splitBrowserOpen && (
            <div
              data-testid="ide-split-browser-pane"
              className="w-[46%] min-w-[260px] border-l border-[#242426] overflow-hidden bg-[#141414]"
            >
              <DevPreviewPane
                activeTab="browser"
                onClose={() => setSplitBrowserOpen(false)}
              />
            </div>
          )}

          {!splitBrowserOpen && splitEditorOpen && openFiles.length > 0 && (() => {
            const secondaryFile =
              openFiles.find((f) => f.path !== activeFile?.path) ?? activeFile;
            if (!secondaryFile) return null;
            return (
              <div
                data-testid="ide-split-secondary-pane"
                className="w-[46%] min-w-[240px] border-l border-[#242426] overflow-hidden bg-[#181818]"
              >
                {classifyFileCategory(getFileBaseName(secondaryFile.path)) === 'markdown' ? (
                  <StudioMarkdownViewer
                    content={secondaryFile.content}
                    onChange={(next) => updateOpenFileContent(secondaryFile.path, next)}
                  />
                ) : (
                  <ZavorthCodeEditor
                    filePath={secondaryFile.path}
                    value={secondaryFile.content}
                    onChange={(next) => updateOpenFileContent(secondaryFile.path, next)}
                  />
                )}
              </div>
            );
          })()}
        </div>

        {/* Vertically Resizable Unified Bottom Panel */}
        {terminalOpen && (
          <>
            <div
              role="separator"
              aria-orientation="horizontal"
              data-testid="ide-resize-terminal"
              onMouseDown={startResize('terminal')}
              className="group relative z-20 -mt-[3px] -mb-[3px] flex h-[7px] shrink-0 cursor-row-resize items-center select-none"
            >
              <div className="h-px w-full bg-[#242426] transition-colors group-hover:h-[2px] group-hover:bg-[#3B82F6] group-active:h-[2px] group-active:bg-[#3B82F6]" />
            </div>
            <div
              data-testid="ide-terminal-drawer"
              style={{ height: `${terminalHeight}px` }}
              className={`flex shrink-0 flex-col overflow-hidden bg-[#111113] ${
                isResizing ? '' : 'transition-[height] duration-150 ease-out'
              }`}
            >
              <div className="flex h-8 shrink-0 items-center justify-between border-b border-white/[0.06] px-3 text-[11px] font-medium">
                <div className="flex items-center gap-4">
                  {([
                    { id: 'problems', label: 'Problems' },
                    { id: 'output', label: 'Output' },
                    { id: 'terminal', label: 'Terminal' },
                    { id: 'debug', label: 'Debug' },
                  ] as const).map((tabItem) => (
                    <button
                      key={tabItem.id}
                      type="button"
                      onClick={() => setBottomTab(tabItem.id)}
                      className={`inline-flex h-8 items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                        bottomTab === tabItem.id
                          ? 'border-[#E4E4E7] text-[#F4F4F5]'
                          : 'border-transparent text-[#6E6E77] hover:text-[#CCCCCC]'
                      }`}
                    >
                      <span>{tabItem.label}</span>
                      {tabItem.id === 'problems' && diagnostics.length > 0 && (
                        <span className="rounded-full bg-white/[0.1] px-1.5 py-0.2 font-mono text-[9.5px] text-[#E4E4E7]">
                          {diagnostics.length}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <div className="relative flex items-center gap-2 normal-case tracking-normal">
                  <button
                    type="button"
                    data-testid="ide-auto-verify-toggle"
                    onClick={() => setAutoVerifyLoop((v) => !v)}
                    className={`inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10px] transition-colors cursor-pointer ${
                      autoVerifyLoop
                        ? 'text-[#93C5FD] hover:bg-white/[0.05]'
                        : 'text-[#6E6E77] hover:text-[#D4D4D8]'
                    }`}
                  >
                    <IconCheck size={10.5} />
                    <span>Auto-Verify</span>
                  </button>
                  {packageScripts.length > 0 && (
                    <div className="relative">
                      <button
                        type="button"
                        data-testid="ide-run-scripts-btn"
                        onClick={() => setScriptsMenuOpen((v) => !v)}
                        className="inline-flex h-5 items-center gap-1 rounded border border-[#2A2A2E] bg-[#1A1A1D] px-2 text-[10.5px] text-[#D4D4D8] hover:border-[#3A3A42] hover:text-white cursor-pointer"
                        title="Run package.json script"
                      >
                        <IconPlayerPlay size={10.5} className="text-zv-success" />
                        <span>Run Script</span>
                        <IconChevronDown size={10} className="text-[#7A7A82]" />
                      </button>

                      {scriptsMenuOpen && (
                        <div
                          data-testid="ide-run-scripts-menu"
                          className="absolute bottom-full right-0 z-40 mb-1.5 w-52 rounded-lg border border-[#2E2E36] bg-[#18181C]/95 p-1 text-[11.5px] shadow-2xl backdrop-blur-xl"
                        >
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#7A7A82]">
                            package.json scripts
                          </div>
                          <div className="max-h-[180px] overflow-y-auto">
                            {packageScripts.map((sc) => (
                              <button
                                key={sc.name}
                                type="button"
                                onClick={() => {
                                  setBottomTab('terminal');
                                  setTerminalOpen(true);
                                  pendingTerminalCommandStore.set(`npm run ${sc.name}`);
                                  setScriptsMenuOpen(false);
                                }}
                                className="flex h-7 w-full items-center justify-between gap-2 rounded px-2 text-left hover:bg-white/[0.08] cursor-pointer"
                              >
                                <span className="flex items-center gap-1.5 font-medium text-[#E4E4E7]">
                                  <IconPlayerPlay size={11} className="text-zv-success" />
                                  <span>{sc.name}</span>
                                </span>
                                <span className="truncate font-mono text-[10px] text-[#6E6E77]">
                                  {sc.cmd}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {diagnostics.length > 0 && (
                    <button
                      type="button"
                      data-testid="ide-auto-heal-btn"
                      onClick={() => {
                        const first = diagnostics[0];
                        if (first) {
                          injectComposerContext(
                            `Fix ${first.severity} in ${first.filePath}:${first.line}: ${first.message}`,
                          );
                          setChatOpen(true);
                        }
                      }}
                      className="inline-flex h-5 items-center gap-1 rounded bg-white/[0.06] px-2 text-[10.5px] text-[#93C5FD] hover:bg-white/[0.12] transition-colors cursor-pointer"
                    >
                      <IconSparkles size={10.5} />
                      <span>Fix error in Chat</span>
                    </button>
                  )}
                  {bottomTab === 'problems' && activeWorkspace?.path && (
                    <button
                      type="button"
                      onClick={() => void runProjectDiagnostics()}
                      disabled={runningDiagnostics}
                      className="inline-flex h-5 items-center gap-1 rounded border border-[#2A2A2E] px-2 text-[10.5px] text-[#A1A1AA] hover:text-[#F4F4F5] disabled:opacity-40 cursor-pointer"
                    >
                      <IconRefresh size={10.5} className={runningDiagnostics ? 'animate-spin' : ''} />
                      <span>{runningDiagnostics ? 'Checking...' : 'Check TS'}</span>
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[#8E8E96]">
                    <IconTerminal2 size={12.5} stroke={1.6} />
                    <span>powershell</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setTerminalOpen(false)}
                    className="inline-flex size-5 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] cursor-pointer"
                    aria-label={t('workspace.closePanel')}
                  >
                    <IconX size={12.5} />
                  </button>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                {bottomTab === 'terminal' ? (
                  <TerminalPane hideHeader />
                ) : bottomTab === 'problems' ? (
                  diagnostics.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-[11.5px] text-[#6E6E77]">
                      0 problems detected in open buffers.
                    </div>
                  ) : (
                    <div className="h-full overflow-y-auto p-2 space-y-1">
                      {diagnostics.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1 text-[11.5px] hover:bg-white/[0.04]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              selectActiveTab(d.filePath);
                              setJumpToLineRequest({ line: d.line, seq: Date.now() });
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                          >
                            {d.severity === 'error' ? (
                              <IconAlertCircle size={13} className="shrink-0 text-[#F87171]" />
                            ) : (
                              <IconAlertTriangle size={13} className="shrink-0 text-[#FBBF24]" />
                            )}
                            <span className="truncate text-[#E4E4E7]">{d.message}</span>
                            <span className="shrink-0 font-mono text-[10px] text-[#7A7A82]">
                              {d.fileName}:{d.line}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              injectComposerContext(
                                `Fix ${d.severity} in ${d.filePath}:${d.line}: ${d.message}`,
                              );
                              setChatOpen(true);
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded bg-white/[0.06] px-2 py-0.5 text-[10.5px] text-[#93C5FD] hover:bg-white/[0.12] cursor-pointer"
                          >
                            <IconSparkles size={10.5} />
                            <span>Fix</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                ) : bottomTab === 'debug' ? (
                  <div data-testid="ide-debug-panel" className="flex h-full flex-col overflow-hidden bg-[#111113] text-[11px]">
                    <div className="flex h-8 shrink-0 items-center justify-between border-b border-white/[0.06] px-3">
                      <div className="flex items-center gap-2">
                        <IconBug size={13} className="text-[#93C5FD]" />
                        <span className="font-medium text-[#E4E4E7]">
                          {activeFile ? getFileBaseName(activeFile.path) : 'Node Inspector'}
                        </span>
                        {activeFile && (breakpointsByPath[activeFile.path]?.length ?? 0) > 0 && (
                          <span className="rounded bg-[#EF4444]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#F87171]">
                            {breakpointsByPath[activeFile.path]?.length} BP
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!debugStatus.active ? (
                          <button
                            type="button"
                            data-testid="ide-debug-start-btn"
                            onClick={() => {
                              if (!activeFile) return;
                              if (activeWorkspace?.path && desktopBridge.isElectron) {
                                void desktopBridge
                                  .sendIpc<{ readonly ok: boolean; readonly status: typeof debugStatus }>(
                                    IPC_CHANNELS.IDE_DEBUG_START,
                                    { workspacePath: activeWorkspace.path, entryFile: activeFile.path },
                                  )
                                  .then((res) => {
                                    if (res?.status) setDebugStatus(res.status);
                                  });
                              } else {
                                setDebugStatus({
                                  active: true,
                                  state: 'running',
                                  entryFile: activeFile.path,
                                  outputLines: [`[debug] Attached to ${getFileBaseName(activeFile.path)}`],
                                });
                              }
                            }}
                            className="inline-flex h-5 items-center gap-1 rounded bg-[#E4E4E7] px-2 text-[10.5px] font-medium text-[#141414] cursor-pointer"
                          >
                            <IconPlayerPlay size={10.5} />
                            <span>{t('action.start')}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid="ide-debug-stop-btn"
                            onClick={() => {
                              if (desktopBridge.isElectron) {
                                void desktopBridge.sendIpc<typeof debugStatus>(IPC_CHANNELS.IDE_DEBUG_STOP, {});
                              }
                              setDebugStatus((prev) => ({
                                ...prev,
                                active: false,
                                state: 'stopped',
                                outputLines: [...prev.outputLines, '[debug] Session stopped'],
                              }));
                            }}
                            className="inline-flex h-5 items-center gap-1 rounded bg-[#EF4444]/20 px-2 text-[10.5px] text-[#F87171] cursor-pointer"
                          >
                            <IconPlayerStop size={10.5} />
                            <span>{t('island.stop')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 font-mono text-[11px] text-[#A1A1AA]">
                      {debugStatus.outputLines.length === 0 ? (
                        <div className="text-[#6E6E77]">Click line gutter to toggle breakpoints, then press Start.</div>
                      ) : (
                        debugStatus.outputLines.map((ln, idx) => <div key={idx}>{ln}</div>)
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-[11.5px] text-[#6E6E77]">
                    Zavorth IDE Gateway & CodeMirror 6 runtime ready.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 3. RIGHT COLUMN: UNIFIED REAL ZAVORTH CHAT (ChatStreamView + TwoLineComposer) */}
      {chatOpen && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            data-testid="ide-resize-chat"
            onMouseDown={startResize('chat')}
            className="group relative z-20 -ml-[3px] -mr-[3px] flex w-[7px] shrink-0 cursor-col-resize justify-center select-none"
          >
            <div className="h-full w-px bg-[#242426] transition-colors group-hover:w-[2px] group-hover:bg-[#3B82F6] group-active:w-[2px] group-active:bg-[#3B82F6]" />
          </div>
          <aside
            data-testid="ide-coupled-chat-sidebar"
            style={{ width: `${chatWidth}px` }}
            className={`flex h-full shrink-0 flex-col overflow-hidden bg-[#111113] ${
              isResizing ? '' : 'transition-[width] duration-150 ease-out'
            }`}
          >
            {/* Unified Chat Sidebar Header */}
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.06] px-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[12px] font-medium text-[#E4E4E7]">
                  {t('common.chat')}
                </span>
                {activeFile && (
                  <span className="inline-flex items-center gap-1 rounded bg-white/[0.04] px-1.5 py-0.5 text-[10.5px] text-[#8E8E96]">
                    <IdeFileGlyph fileName={getFileBaseName(activeFile.path)} />
                    <span className="max-w-[120px] truncate">{getFileBaseName(activeFile.path)}</span>
                    {editorSelection && (
                      <span className="font-mono text-[9.5px] text-[#6E6E77]">
                        L{editorSelection.startLine}-{editorSelection.endLine}
                      </span>
                    )}
                  </span>
                )}
              </div>

              <div className="relative flex items-center gap-0.5">
                {activeFile && chatMessages.some((m) => m.role === 'assistant' && /```[\s\S]*?```/.test(m.content || '')) && (
                  <button
                    type="button"
                    data-testid="ide-chat-stage-snippet-btn"
                    onClick={() => {
                      const latest = [...chatMessages].reverse().find((m) => m.role === 'assistant' && /```[\s\S]*?```/.test(m.content || ''));
                      const match = latest?.content?.match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
                      const code = match?.[1]?.trimEnd();
                      if (!code) return;
                      stageMultiFilePatches([
                        {
                          batchId: `chat-${Date.now()}`,
                          filePath: activeFile.path,
                          originalContent: activeFile.content,
                          proposedContent: code,
                          description: 'Apply snippet from Chat',
                          source: 'chat',
                        },
                      ]);
                      setProposedByPath((prev) => ({ ...prev, [activeFile.path]: code }));
                    }}
                    title="Stage latest Chat code snippet into IDE"
                    className="inline-flex size-6 items-center justify-center rounded text-[#93C5FD] hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <IconSparkles size={13.5} stroke={1.6} />
                  </button>
                )}
                <button
                  type="button"
                  data-testid="ide-project-rules-btn"
                  onClick={() => setRulesOpen((v) => !v)}
                  title="Project Rules (.zavorthrules)"
                  className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                    rulesOpen || projectRules.trim()
                      ? 'bg-white/[0.08] text-[#93C5FD]'
                      : 'text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7]'
                  }`}
                >
                  <IconPin size={13.5} stroke={1.6} />
                </button>
                <button
                  type="button"
                  data-testid="ide-add-context-btn"
                  onClick={() => setMentionPickerOpen((v) => !v)}
                  title="Add file context"
                  className="inline-flex size-6 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] transition-colors cursor-pointer"
                >
                  <IconAt size={13.5} stroke={1.7} />
                </button>
                <button
                  type="button"
                  onClick={() => void createNewSession()}
                  title="New chat"
                  className="inline-flex size-6 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] transition-colors cursor-pointer"
                >
                  <IconPlus size={14} stroke={1.7} />
                </button>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  title="Close AI Sidebar"
                  className="inline-flex size-6 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] transition-colors cursor-pointer"
                >
                  <IconX size={14} stroke={1.7} />
                </button>

                {mentionPickerOpen && (
                  <div className="absolute right-0 top-full z-40 mt-1 w-[240px] rounded-lg border border-[#2A2A2E] bg-[#1A1A1D] p-1 shadow-xl">
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#7A7A82]">
                      Attach File to Chat
                    </div>
                    <div className="max-h-[180px] overflow-y-auto">
                      {mentionCandidates.length === 0 ? (
                        <div className="px-2 py-1.5 text-[11px] text-[#6E6E77]">
                          No workspace files available
                        </div>
                      ) : (
                        mentionCandidates.map((item) => (
                          <button
                            key={item.path}
                            type="button"
                            onClick={() => {
                              injectComposerContext(`@${item.path} `);
                              setMentionPickerOpen(false);
                            }}
                            className="flex h-6 w-full items-center gap-1.5 rounded px-2 text-left text-[11.5px] text-[#CCCCCC] hover:bg-white/[0.06] cursor-pointer"
                          >
                            <IdeFileGlyph fileName={item.name} />
                            <span className="truncate">{item.name}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Sleek Inline Project Rules Drawer (.zavorthrules) */}
            {rulesOpen && (
              <div
                data-testid="ide-project-rules-popover"
                className="shrink-0 border-b border-[#242426] bg-[#161619] px-3 py-2.5 text-[11.5px] animate-in fade-in slide-in-from-top-1 duration-150"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <IconPin size={11.5} className="shrink-0 text-[#93C5FD]" />
                    <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#CCCCCC]">
                      {t('bots.inspector.section.rules')}
                    </span>
                    <span className="truncate font-mono text-[10px] text-[#6E6E77]">
                      .zavorthrules
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = projectRules.trim();
                        if (trimmed) {
                          injectComposerContext(`[Project Rules]\n${trimmed}\n\n`);
                        }
                        setRulesOpen(false);
                      }}
                      className="rounded-md border border-[#2E2E36] bg-white/[0.06] px-2 py-0.5 text-[10.5px] font-medium text-[#E4E4E7] hover:bg-white/[0.12] transition-colors cursor-pointer"
                    >
                      {t('bots.sidebar.pin')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRulesOpen(false)}
                      className="inline-flex size-5 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] cursor-pointer"
                      aria-label={t('action.close')}
                    >
                      <IconX size={11.5} />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={projectRules}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProjectRules(val);
                    try {
                      localStorage.setItem('zavorth.ide.projectRules', val);
                    } catch (error) { rendererLogger.debug('ignore storage errors', error); }
                  }}
                  placeholder="Add persistent project rules (e.g. strict TypeScript, i18n keys)..."
                  className="w-full resize-none rounded-md border border-[#26262C] bg-[#121215] px-2.5 py-1.5 text-[11.5px] leading-relaxed text-[#E4E4E7] placeholder:text-[#5A5A62] focus:border-[#3B82F6]/60 focus:outline-none"
                />
              </div>
            )}

            {/* Real Unified Chat Stream (same session, swarms, tools, approvals as Chat Mode) */}
            <div className="min-h-0 flex-1 flex flex-col overflow-hidden bg-[#111113]">
              <ChatStreamView
                sessionId={activeSessionId}
                compactSidebar
                onReplyText={(suggested) => setComposerSeed(suggested)}
                onOpenTerminal={() => {
                  setTerminalOpen(true);
                  setBottomTab('terminal');
                }}
                onOpenFiles={() => setExplorerOpen(true)}
              />
            </div>

            {/* Real Unified TwoLineComposer (Compact IDE mode: sleek height, no duplicate folder selector) */}
            <div className="shrink-0 border-t border-white/[0.06] bg-[#111113]">
              <TwoLineComposer initialPrompt={composerSeed} compact />
            </div>
          </aside>
        </>
      )}

      {/* LSP References Floating Card (Shift+F12) — positioned cleanly inside top-right of Editor */}
      {referencesList && (
        <div
          data-testid="ide-references-popover"
          className="absolute right-[400px] top-24 z-50 w-[340px] rounded-xl border border-[#2E2E36] bg-[#18181C]/95 p-2 text-[11.5px] shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="font-mono text-[10.5px] font-semibold text-[#93C5FD]">
              References ({referencesList.length})
            </span>
            <button
              type="button"
              onClick={() => setReferencesList(null)}
              className="text-[#7A7A82] hover:text-[#F4F4F5] cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={12} />
            </button>
          </div>
          <div className="max-h-[180px] space-y-0.5 overflow-y-auto">
            {referencesList.map((ref, i) => (
              <button
                key={`${ref.filePath}:${ref.line}:${i}`}
                type="button"
                onClick={() => {
                  void openFileInEditor({ path: ref.filePath });
                  setJumpToLineRequest({ line: ref.line, seq: Date.now() });
                  setReferencesList(null);
                }}
                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left hover:bg-white/[0.06] cursor-pointer"
              >
                <span className="truncate font-mono text-[11px] text-[#E4E4E7]">
                  {getFileBaseName(ref.filePath)}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-[#7A7A82]">
                  :{ref.line}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* EXPLORER CONTEXT MENU (Rename · Duplicate · Copy Path · Delete) */}
      {contextMenu && (
        <div
          data-testid="ide-explorer-context-menu"
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
          onMouseLeave={() => setContextMenu(null)}
          className="fixed z-50 w-44 rounded-lg border border-[#2E2E36] bg-[#18181C]/95 p-1 text-[12px] text-[#D4D4D8] shadow-2xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100"
        >
          <button
            type="button"
            data-testid="ide-ctx-rename"
            onClick={() => {
              setRenamingPath(contextMenu.path);
              setRenameValue(contextMenu.name);
              setContextMenu(null);
            }}
            className="flex h-7 w-full items-center gap-2 rounded px-2 text-left hover:bg-white/[0.08] cursor-pointer"
          >
            <IconEdit size={13} className="text-[#8E8E96]" />
            <span>{t('cockpit.devices.rename')}</span>
          </button>
          {!contextMenu.isDir && (
            <button
              type="button"
              data-testid="ide-ctx-duplicate"
              onClick={() => {
                handleDuplicateFile(contextMenu.path, contextMenu.name);
                setContextMenu(null);
              }}
              className="flex h-7 w-full items-center gap-2 rounded px-2 text-left hover:bg-white/[0.08] cursor-pointer"
            >
              <IconCopy size={13} className="text-[#8E8E96]" />
              <span>Duplicate</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(contextMenu.path);
              setContextMenu(null);
            }}
            className="flex h-7 w-full items-center gap-2 rounded px-2 text-left hover:bg-white/[0.08] cursor-pointer"
          >
            <IconCopy size={13} className="text-[#8E8E96]" />
            <span>Copy Path</span>
          </button>
          <div className="my-1 border-t border-[#242428]" />
          <button
            type="button"
            data-testid="ide-ctx-delete"
            onClick={() => {
              handleDeleteEntry(contextMenu.path);
              setContextMenu(null);
            }}
            className="flex h-7 w-full items-center gap-2 rounded px-2 text-left text-zv-danger hover:bg-zv-danger/15 cursor-pointer"
          >
            <IconTrash size={13} />
            <span>{t('marketplace.action.delete')}</span>
          </button>
        </div>
      )}

      {/* CURSOR-STYLE QUICK OPEN PALETTE (Ctrl+P) */}
      {quickOpenOpen && (
        <div
          data-testid="ide-quick-open-modal"
          onClick={() => setQuickOpenOpen(false)}
          className="absolute inset-0 z-50 flex items-start justify-center bg-black/45 pt-14 backdrop-blur-[1px]"
        >
          <div
            onClick={(ev) => ev.stopPropagation()}
            className="w-full max-w-[480px] overflow-hidden rounded-xl border border-[#2E2E34] bg-[#18181B] shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-[#242428] px-3 py-2">
              <IconSearch size={14} className="shrink-0 text-[#7A7A82]" />
              <input
                type="text"
                autoFocus
                value={quickOpenQuery}
                onChange={(e) => setQuickOpenQuery(e.target.value)}
                placeholder="Open file or create document..."
                className="h-6 min-w-0 flex-1 bg-transparent text-[12.5px] text-[#F4F4F5] placeholder:text-[#6E6E77] focus:outline-none"
              />
              <kbd className="rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#7A7A82]">
                Esc
              </kbd>
            </div>

            <div className="max-h-[280px] overflow-y-auto p-1.5">
              {isCommandMode ? (
                filteredCommands.length === 0 ? (
                  <div className="px-2 py-3 text-center text-[11.5px] text-[#6E6E77]">
                    No matching commands
                  </div>
                ) : (
                  filteredCommands.map((cmd) => (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        cmd.run();
                        setQuickOpenOpen(false);
                        setQuickOpenQuery('');
                      }}
                      className="flex h-7 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-[12px] text-[#D4D4D8] hover:bg-white/[0.06] cursor-pointer"
                    >
                      <span className="truncate">{cmd.label}</span>
                      {cmd.shortcut && (
                        <kbd className="rounded bg-[#222226] px-1.5 py-0.5 font-mono text-[10px] text-[#8E8E96]">
                          {cmd.shortcut}
                        </kbd>
                      )}
                    </button>
                  ))
                )
              ) : (
                <>
                  {quickOpenItems.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        const existing = openFiles.find((f) => f.path === item.path);
                        if (existing) selectActiveTab(existing.path);
                        else void openFileInEditor({ path: item.path });
                        setQuickOpenOpen(false);
                        setQuickOpenQuery('');
                      }}
                      className="flex h-7 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-[12px] text-[#D4D4D8] hover:bg-white/[0.06] cursor-pointer"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <IdeFileGlyph fileName={item.name} />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="truncate text-[10.5px] text-[#6E6E77]">{item.path}</span>
                    </button>
                  ))}

                  <div className="mt-1 border-t border-[#242428] pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        createDocumentTab(
                          `Document-${openFiles.length + 1}.md`,
                          '# New Document\n\nWrite notes, specs, or architecture plans here.\n',
                        );
                        setQuickOpenOpen(false);
                        setQuickOpenQuery('');
                      }}
                      className="flex h-7 w-full items-center gap-2 rounded-md px-2.5 text-left text-[12px] text-[#93C5FD] hover:bg-white/[0.06] cursor-pointer"
                    >
                      <IconFileText size={13} />
                      <span>New Markdown Document (.md)</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
