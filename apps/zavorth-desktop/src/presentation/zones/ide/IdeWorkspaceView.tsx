import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowUp,
  IconAt,
  IconBook,
  IconBrain,
  IconChevronDown,
  IconChevronRight,
  IconCode,
  IconEye,
  IconFile,
  IconFilePlus,
  IconFileText,
  IconFiles,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconGitBranch,
  IconLayoutBottombar,
  IconLayoutSidebar,
  IconLayoutSidebarRight,
  IconLoader2,
  IconMicrophone,
  IconPhoto,
  IconPlayerStop,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTable,
  IconTerminal2,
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
  selectActiveTab,
  updateOpenFileContent,
} from '@/core/workspace/WorkspaceFilesBus';
import {
  activeSessionIdStore,
  activeWorkspaceStore,
  effortLevelStore,
  promptOpenProjectFolder,
  selectedModelStore,
  updateEffortLevel,
  updateSelectedModel,
} from '@/core/session/SessionBus';
import type { FileTreeNode } from '../../../../electron/bridge/IpcContracts';
import { useVoiceDictation } from '@/core/voice/useVoiceDictation';
import { ZavorthCodeEditor, type EditorSelectionRange } from './ZavorthCodeEditor';
import { TerminalPane } from '../workspace/TerminalPane';
import { ChangesPane } from '../workspace/ChangesPane';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { chatMessagesStore, chatSessionIdStore, chatStreamingStore } from '@/core/gateway/GatewayStores';
import { ModelSelectorPopover } from '../composer/ModelSelectorPopover';
import { EffortPopover, formatEffortLabel } from '../composer/EffortPopover';
import { StudioMarkdownViewer } from '../studio/viewers/StudioMarkdownViewer';
import { StudioJsonViewer } from '../studio/viewers/StudioJsonViewer';
import { StudioPdfViewer } from '../studio/viewers/StudioPdfViewer';
import { StudioEpubViewer } from '../studio/viewers/StudioEpubViewer';
import { StudioMediaViewer } from '../studio/viewers/StudioMediaViewer';
import { StudioSpreadsheetViewer } from '../studio/viewers/StudioSpreadsheetViewer';
import { StudioOfficeViewer } from '../studio/viewers/StudioOfficeViewer';
import './ide-cursor-theme.css';

export interface IdeWorkspaceViewProps {
  readonly onExitIdeMode: () => void;
}

interface OutlineSymbol {
  readonly name: string;
  readonly kind: string;
  readonly line: number;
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

function flattenWorkspaceFiles(nodes: readonly FileTreeNode[]): readonly FileTreeNode[] {
  const out: FileTreeNode[] = [];
  const walk = (list: readonly FileTreeNode[]) => {
    for (const node of list) {
      if (node.type === 'file') out.push(node);
      if (node.children && node.children.length > 0) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

/** Crisp Cursor / VS Code-style file glyph for both code and universal document types. */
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
  readonly onSelectFile: (path: string) => void;
}> = ({ node, depth, activePath, onSelectFile }) => {
  const [expanded, setExpanded] = useState(depth < 1);
  const isDir = node.type === 'directory';
  const isSelected = !isDir && activePath === node.path;

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          if (isDir) setExpanded((e) => !e);
          else onSelectFile(node.path);
        }}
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
        <span className="truncate">{node.name}</span>
      </button>
      {isDir && expanded && node.children && node.children.length > 0 && (
        <div>
          {node.children.map((child) => (
            <IdeTreeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              activePath={activePath}
              onSelectFile={onSelectFile}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Cursor Dark-inspired coupled Zavorth IDE Mode.
 * Full-width 3-pane resizable layout supporting ANY file or document format:
 * Left: File Explorer + Simplified Symbol Outline | Center: Tabbed Universal Editor/Previewer (CodeMirror 6+, Markdown, JSON, PDF, EPUB, Spreadsheets, Office, Media) + Ctrl+K Inline Agent Edit + Ctrl+P Quick Open + Unified Terminal | Right: Agentic AI Chat Sidebar with @ context mentions, active selection context, Model & Reasoning Level selectors.
 */
export const IdeWorkspaceView: React.FC<IdeWorkspaceViewProps> = ({ onExitIdeMode }) => {
  const t = useTranslator();
  const fileTree = useStore(fileTreeStore);
  const openFiles = useStore(openFilesStore);
  const activeFile = useStore(activeFileStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const chatSessionId = useStore(chatSessionIdStore);
  const gatewayMessages = useStore(chatMessagesStore);
  const isGatewayStreaming = useStore(chatStreamingStore);
  const selectedModel = useStore(selectedModelStore);
  const effort = useStore(effortLevelStore);

  const [localMessages, setLocalMessages] = useState<
    readonly { readonly id: string; readonly role: 'user' | 'assistant'; readonly text: string }[]
  >([]);

  // Resizable panel dimensions
  const [explorerWidth, setExplorerWidth] = useState(236);
  const [chatWidth, setChatWidth] = useState(356);
  const [terminalHeight, setTerminalHeight] = useState(185);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(true);

  const [leftTab, setLeftTab] = useState<'files' | 'search' | 'git'>('files');
  const [bottomTab, setBottomTab] = useState<'terminal' | 'problems' | 'output'>('terminal');
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [creatingKind, setCreatingKind] = useState<'file' | 'folder' | null>(null);
  const [createName, setCreateName] = useState('');
  const [jumpToLineRequest, setJumpToLineRequest] = useState<{ readonly line: number; readonly seq: number } | null>(
    null,
  );
  const [docViewMode, setDocViewMode] = useState<'code' | 'preview'>('code');
  const [quickOpenOpen, setQuickOpenOpen] = useState(false);
  const [quickOpenQuery, setQuickOpenQuery] = useState('');

  // Agentic context & composer state
  const [editorSelection, setEditorSelection] = useState<EditorSelectionRange | null>(null);
  const [pinnedContextPaths, setPinnedContextPaths] = useState<readonly string[]>([]);
  const [mentionPickerOpen, setMentionPickerOpen] = useState(false);
  const [aiDraft, setAiDraft] = useState('');
  const [isSendingAi, setIsSendingAi] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState(false);
  const [isEffortOpen, setIsEffortOpen] = useState(false);
  const aiDraftRef = useRef(aiDraft);
  aiDraftRef.current = aiDraft;

  const voice = useVoiceDictation({
    onTranscript: (spoken) => {
      const cur = aiDraftRef.current.trim();
      setAiDraft(cur ? `${cur} ${spoken}` : spoken);
    },
  });

  useEffect(() => {
    if (fileTree.length === 0) {
      void loadWorkspaceFileTree();
    }
  }, [fileTree.length]);

  // Global Ctrl+P Quick Open palette shortcut inside IDE Mode
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'p') {
        ev.preventDefault();
        setQuickOpenOpen((v) => !v);
      } else if (ev.key === 'Escape' && quickOpenOpen) {
        setQuickOpenOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickOpenOpen]);

  const activeCategory = useMemo(
    () => (activeFile ? classifyFileCategory(activeFile.name) : 'code'),
    [activeFile],
  );

  // Default non-code rich documents to Preview when switched to
  useEffect(() => {
    if (!activeFile) return;
    const cat = classifyFileCategory(activeFile.name);
    setDocViewMode(cat === 'code' || cat === 'json' ? 'code' : 'preview');
    setEditorSelection(null);
  }, [activeFile?.path]);

  const flatWorkspaceFiles = useMemo(() => flattenWorkspaceFiles(fileTree), [fileTree]);

  const outlineSymbols = useMemo(
    () => (activeFile && activeCategory === 'code' ? extractOutlineSymbols(activeFile.content) : []),
    [activeCategory, activeFile],
  );

  const hasOpenedFolder = fileTree.length > 0 && Boolean(activeWorkspace?.path);

  const startResize = useCallback(
    (axis: 'explorer' | 'chat' | 'terminal') => (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const initExplorer = explorerWidth;
      const initChat = chatWidth;
      const initTerm = terminalHeight;

      const onMove = (ev: MouseEvent) => {
        if (axis === 'explorer') {
          setExplorerWidth(Math.max(175, Math.min(440, initExplorer + (ev.clientX - startX))));
        } else if (axis === 'chat') {
          setChatWidth(Math.max(280, Math.min(540, initChat - (ev.clientX - startX))));
        } else {
          setTerminalHeight(Math.max(105, Math.min(440, initTerm - (ev.clientY - startY))));
        }
      };

      const onUp = () => {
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

  const createDocumentTab = useCallback(
    (fileName: string, initialContent = '') => {
      const targetPath = fileName.includes('/') ? fileName : `src/${fileName}`;
      openFilesStore.set([
        ...openFilesStore.get(),
        {
          path: targetPath,
          name: targetPath.split('/').pop() || targetPath,
          content: initialContent,
          savedContent: initialContent,
          language: targetPath.split('.').pop() || 'plaintext',
          isDirty: false,
          isPinned: true,
          diskModifiedExternally: false,
        },
      ]);
      selectActiveTab(targetPath);
    },
    [],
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

  const dispatchPromptToGateway = useCallback(
    async (promptText: string) => {
      const client = getRendererGatewayClient();
      const sid = chatSessionId || activeSessionId;
      if (client && sid && typeof client.sendSessionMessage === 'function') {
        await client.sendSessionMessage({ sessionId: sid, content: promptText });
      }
    },
    [activeSessionId, chatSessionId],
  );

  const handleInlineEditSubmit = useCallback(
    async (instruction: string, sel: EditorSelectionRange | null) => {
      if (!activeFile) return;
      const scope = sel
        ? `[Inline Edit on ${activeFile.path} L${sel.startLine}-${sel.endLine}]\n\`\`\`\n${sel.text}\n\`\`\`\nInstruction: ${instruction}`
        : `[Inline Edit on ${activeFile.path}]\nInstruction: ${instruction}`;
      setLocalMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text: `Ctrl+K (${activeFile.name}): ${instruction}` },
      ]);
      try {
        await dispatchPromptToGateway(scope);
      } catch (err: unknown) {
        console.warn('[IdeWorkspaceView] Inline edit failed:', err);
      }
    },
    [activeFile, dispatchPromptToGateway],
  );

  const handleSendAiPrompt = async (e?: React.FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const text = (overrideText ?? aiDraft).trim();
    if (!text || isSendingAi) return;
    const contextParts: string[] = [];
    if (activeFile) {
      contextParts.push(
        editorSelection
          ? `[Active file: ${activeFile.path} L${editorSelection.startLine}-${editorSelection.endLine}]\n\`\`\`\n${editorSelection.text}\n\`\`\``
          : `[Active file: ${activeFile.path}]`,
      );
    }
    for (const pinned of pinnedContextPaths) {
      if (pinned !== activeFile?.path) {
        contextParts.push(`[Context file: ${pinned}]`);
      }
    }
    const payload = contextParts.length > 0 ? `${contextParts.join('\n')}\n\n${text}` : text;
    setAiDraft('');
    setLocalMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);
    setIsSendingAi(true);
    try {
      await dispatchPromptToGateway(payload);
    } catch (err: unknown) {
      console.warn('[IdeWorkspaceView] Failed to send chat prompt:', err);
    } finally {
      setIsSendingAi(false);
    }
  };

  const renderedMessages = useMemo(() => {
    if (gatewayMessages.length > 0) {
      return gatewayMessages.slice(-24).map((m) => ({
        id: m.id,
        role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
        text: m.content,
      }));
    }
    return localMessages;
  }, [gatewayMessages, localMessages]);

  const mentionCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: { readonly path: string; readonly name: string }[] = [];
    for (const f of openFiles) {
      if (!seen.has(f.path)) {
        seen.add(f.path);
        list.push({ path: f.path, name: f.name });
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

  const quickOpenItems = useMemo(() => {
    const q = quickOpenQuery.trim().toLowerCase();
    return mentionCandidates.filter(
      (item) => !q || item.name.toLowerCase().includes(q) || item.path.toLowerCase().includes(q),
    );
  }, [mentionCandidates, quickOpenQuery]);

  const modelDisplayName =
    selectedModel.id.toLowerCase() === 'auto' ? t('common.auto') : selectedModel.name;

  const canTogglePreview = activeCategory === 'markdown' || activeCategory === 'json';

  return (
    <div
      data-testid="zavorth-ide-workspace"
      className="relative flex h-full w-full min-h-0 overflow-hidden bg-[#141414] text-[#D4D4D8] select-none"
    >
      {/* 1. LEFT COLUMN: CURSOR DARK FILE EXPLORER + SIMPLIFIED OUTLINE */}
      {explorerOpen && (
        <>
          <aside
            data-testid="ide-file-explorer"
            style={{ width: `${explorerWidth}px` }}
            className="flex h-full shrink-0 flex-col overflow-hidden bg-[#141414]"
          >
            {/* Top Activity Icon Strip */}
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#242426] px-2">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setLeftTab('files')}
                  title="Explorer"
                  className={`inline-flex size-7 items-center justify-center rounded-[5px] transition-colors cursor-pointer ${
                    leftTab === 'files'
                      ? 'bg-white/[0.08] text-[#F4F4F5]'
                      : 'text-[#7A7A82] hover:bg-white/[0.04] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconFiles size={15} stroke={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('search')}
                  title={t('common.search')}
                  className={`inline-flex size-7 items-center justify-center rounded-[5px] transition-colors cursor-pointer ${
                    leftTab === 'search'
                      ? 'bg-white/[0.08] text-[#F4F4F5]'
                      : 'text-[#7A7A82] hover:bg-white/[0.04] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconSearch size={15} stroke={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('git')}
                  title="Source Control"
                  className={`inline-flex size-7 items-center justify-center rounded-[5px] transition-colors cursor-pointer ${
                    leftTab === 'git'
                      ? 'bg-white/[0.08] text-[#F4F4F5]'
                      : 'text-[#7A7A82] hover:bg-white/[0.04] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconGitBranch size={15} stroke={1.6} />
                </button>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setCreatingKind('file')}
                  title="New File"
                  className="inline-flex size-6 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] transition-colors cursor-pointer"
                >
                  <IconFilePlus size={14} stroke={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingKind('folder')}
                  title="New Folder"
                  className="inline-flex size-6 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] transition-colors cursor-pointer"
                >
                  <IconFolderPlus size={14} stroke={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => void loadWorkspaceFileTree()}
                  title={t('instructions.refresh')}
                  className="inline-flex size-6 items-center justify-center rounded text-[#7A7A82] hover:bg-white/[0.06] hover:text-[#E4E4E7] transition-colors cursor-pointer"
                >
                  <IconRefresh size={13.5} stroke={1.6} />
                </button>
              </div>
            </div>

            {leftTab === 'git' ? (
              <div className="min-h-0 flex-1 overflow-hidden">
                <ChangesPane />
              </div>
            ) : leftTab === 'search' ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2 p-2.5">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('rooms.files.searchPlaceholder')}
                  className="h-7 w-full rounded-[5px] border border-[#2A2A2E] bg-[#1A1A1D] px-2 text-[12px] text-[#E4E4E7] placeholder:text-[#6E6E77] focus:border-[#3B82F6] focus:outline-none"
                />
                <div className="flex-1 overflow-y-auto text-[12px] text-[#8E8E96]">
                  {flatWorkspaceFiles
                    .filter(
                      (n) =>
                        !searchQuery.trim() ||
                        n.name.toLowerCase().includes(searchQuery.trim().toLowerCase()),
                    )
                    .map((n) => (
                      <button
                        key={n.path}
                        type="button"
                        onClick={() => void openFileInEditor(n.path)}
                        className="flex h-6 w-full items-center gap-1.5 rounded px-1.5 text-left text-[#B4B4BC] hover:bg-[#1E1E22] hover:text-[#F4F4F5] cursor-pointer"
                      >
                        <IdeFileGlyph fileName={n.name} />
                        <span className="truncate">{n.name}</span>
                      </button>
                    ))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex h-7 shrink-0 items-center justify-between px-3 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#7A7A82]">
                  <span className="truncate">
                    {hasOpenedFolder ? activeWorkspace?.name : 'NO FOLDER OPENED'}
                  </span>
                </div>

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
                        onSelectFile={(p) => void openFileInEditor(p)}
                      />
                    ))
                  )}
                </div>

                {/* Simplified, Clean Symbol Outline (No clunky boxes) */}
                <div className="shrink-0 border-t border-[#242426]">
                  <button
                    type="button"
                    onClick={() => setOutlineOpen((v) => !v)}
                    className="flex h-7 w-full items-center gap-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#7A7A82] hover:text-[#D4D4D8] transition-colors cursor-pointer"
                  >
                    {outlineOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
                    <span>Outline</span>
                  </button>
                  {outlineOpen && (
                    <div className="max-h-[136px] overflow-y-auto pb-1.5">
                      {outlineSymbols.length === 0 ? (
                        <div className="px-4 py-1 text-[11px] text-[#5A5A62]">
                          No symbols
                        </div>
                      ) : (
                        outlineSymbols.map((sym) => (
                          <button
                            key={`${sym.line}-${sym.name}`}
                            type="button"
                            onClick={() =>
                              setJumpToLineRequest({ line: sym.line, seq: Date.now() })
                            }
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

          {/* Draggable Divider: Explorer <-> Editor */}
          <div
            data-testid="ide-resize-explorer"
            onMouseDown={startResize('explorer')}
            className="w-[1px] shrink-0 cursor-col-resize bg-[#242426] transition-colors hover:w-[2px] hover:bg-[#3B82F6]"
          />
        </>
      )}

      {/* 2. CENTER COLUMN: UNIVERSAL MULTI-FORMAT EDITOR / VIEWER + UNIFIED BOTTOM PANEL */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#181818]">
        {/* Cursor-style Editor Tab Bar */}
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#242426] bg-[#141414]">
          <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto">
            {openFiles.map((tab) => {
              const isActive = activeFile?.path === tab.path;
              return (
                <div
                  key={tab.path}
                  onClick={() => selectActiveTab(tab.path)}
                  className={`group flex h-full shrink-0 items-center gap-1.5 border-r border-[#242426] pl-3 pr-2 text-[12px] transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#181818] text-[#F4F4F5]'
                      : 'bg-[#141414] text-[#85858D] hover:bg-[#1A1A1D] hover:text-[#CCCCCC]'
                  }`}
                >
                  <IdeFileGlyph fileName={tab.name} />
                  <span className="max-w-[160px] truncate">{tab.name}</span>
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      closeFileTab(tab.path);
                    }}
                    className="relative ml-0.5 inline-flex size-4 items-center justify-center rounded hover:bg-white/[0.1] cursor-pointer"
                    aria-label={`Close ${tab.name}`}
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

          {/* Right Tab Strip Controls: Code/Preview Toggle + Quick Open (Ctrl+P) + Layout Toggles */}
          <div className="flex shrink-0 items-center gap-1 px-2">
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
                  <span>{t('chat.embed.code')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDocViewMode('preview')}
                  className={`inline-flex h-5 items-center gap-1 rounded px-2 transition-colors cursor-pointer ${
                    docViewMode === 'preview' ? 'bg-white/[0.1] text-[#F4F4F5]' : 'text-[#85858D] hover:text-[#D4D4D8]'
                  }`}
                >
                  <IconEye size={11} />
                  <span>{t('studio.tab.preview')}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              data-testid="ide-quick-open-btn"
              onClick={() => setQuickOpenOpen(true)}
              title="Quick Open (Ctrl+P)"
              className="mr-1 inline-flex h-6 items-center gap-1.5 rounded-[5px] border border-[#242426] bg-[#1A1A1D] px-2 text-[10.5px] text-[#85858D] hover:border-[#323238] hover:text-[#E4E4E7] transition-colors cursor-pointer"
            >
              <IconSearch size={11} />
              <span className="hidden sm:inline">Ctrl+P</span>
            </button>

            <button
              type="button"
              onClick={() => setExplorerOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                explorerOpen ? 'text-[#E4E4E7] bg-white/[0.07]' : 'text-[#7A7A82] hover:text-[#D4D4D8]'
              }`}
              title="Toggle Explorer"
            >
              <IconLayoutSidebar size={14} stroke={1.6} />
            </button>
            <button
              type="button"
              onClick={() => setTerminalOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                terminalOpen ? 'text-[#E4E4E7] bg-white/[0.07]' : 'text-[#7A7A82] hover:text-[#D4D4D8]'
              }`}
              title="Toggle Bottom Panel"
            >
              <IconLayoutBottombar size={14} stroke={1.6} />
            </button>
            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded transition-colors cursor-pointer ${
                chatOpen ? 'text-[#E4E4E7] bg-white/[0.07]' : 'text-[#7A7A82] hover:text-[#D4D4D8]'
              }`}
              title="Toggle AI Sidebar"
            >
              <IconLayoutSidebarRight size={14} stroke={1.6} />
            </button>
          </div>
        </div>

        {/* Center Universal Workspace Canvas (Code + Markdown + JSON + PDF + EPUB + Office + Spreadsheets + Media) */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {activeFile ? (
            activeCategory === 'markdown' && docViewMode === 'preview' ? (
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
              <StudioSpreadsheetViewer fileName={activeFile.name} content={activeFile.content} />
            ) : activeCategory === 'pdf' ? (
              <StudioPdfViewer fileName={activeFile.name} content={activeFile.content} />
            ) : activeCategory === 'epub' ? (
              <StudioEpubViewer fileName={activeFile.name} rawTextFallback={activeFile.content} />
            ) : activeCategory === 'office' ? (
              <StudioOfficeViewer
                fileName={activeFile.name}
                filePath={activeFile.path}
                content={activeFile.content}
              />
            ) : activeCategory === 'media' ? (
              <StudioMediaViewer fileName={activeFile.name} content={activeFile.content} />
            ) : (
              <ZavorthCodeEditor
                filePath={activeFile.path}
                value={activeFile.content}
                jumpToLineRequest={jumpToLineRequest}
                onSelectionChange={setEditorSelection}
                onInlineEditSubmit={handleInlineEditSubmit}
                onChange={(next) => updateOpenFileContent(activeFile.path, next)}
                onSave={() => void saveFileWithConflictCheck(activeFile.path, activeFile.content)}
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

        {/* Vertically Resizable Unified Bottom Panel */}
        {terminalOpen && (
          <>
            <div
              data-testid="ide-resize-terminal"
              onMouseDown={startResize('terminal')}
              className="h-[1px] shrink-0 cursor-row-resize bg-[#242426] transition-colors hover:h-[2px] hover:bg-[#3B82F6]"
            />
            <div
              data-testid="ide-terminal-drawer"
              style={{ height: `${terminalHeight}px` }}
              className="flex shrink-0 flex-col overflow-hidden bg-[#141414]"
            >
              <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#242426] px-3 text-[10.5px] font-medium uppercase tracking-[0.06em]">
                <div className="flex items-center gap-5">
                  {(['problems', 'output', 'terminal'] as const).map((tabId) => (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => setBottomTab(tabId)}
                      className={`h-8 border-b transition-colors cursor-pointer ${
                        bottomTab === tabId
                          ? 'border-[#E4E4E7] text-[#F4F4F5]'
                          : 'border-transparent text-[#7A7A82] hover:text-[#CCCCCC]'
                      }`}
                    >
                      {tabId}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 normal-case tracking-normal">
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
                ) : (
                  <div className="flex h-full items-center justify-center text-[11.5px] text-[#6E6E77]">
                    {`0 ${bottomTab} entries in workspace.`}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 3. RIGHT COLUMN: AGENTIC CURSOR-STYLE AI CHAT SIDEBAR */}
      {chatOpen && (
        <>
          <div
            data-testid="ide-resize-chat"
            onMouseDown={startResize('chat')}
            className="w-[1px] shrink-0 cursor-col-resize bg-[#242426] transition-colors hover:w-[2px] hover:bg-[#3B82F6]"
          />
          <aside
            data-testid="ide-coupled-chat-sidebar"
            style={{ width: `${chatWidth}px` }}
            className="flex h-full shrink-0 flex-col overflow-hidden bg-[#141414]"
          >
            {/* AI Sidebar Header */}
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#242426] px-3">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#CCCCCC]">
                {t('common.chat')}
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setLocalMessages([]);
                    setAiDraft('');
                  }}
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
              </div>
            </div>

            {/* Agentic Context Strip: @ Add Context + Active File + Live Selection + Pinned Files */}
            <div className="relative flex shrink-0 flex-wrap items-center gap-1.5 px-3 pt-2.5 pb-1 text-[11px]">
              <button
                type="button"
                data-testid="ide-add-context-btn"
                onClick={() => setMentionPickerOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-[5px] border border-[#2A2A2E] bg-[#1A1A1D] px-2 py-0.5 text-[#9E9EA6] hover:border-[#3A3A42] hover:text-[#F4F4F5] transition-colors cursor-pointer"
              >
                <IconAt size={11} />
                <span>Add Context</span>
              </button>

              {activeFile && (
                <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#2A2A2E] bg-[#1B1B1E] px-2 py-0.5 text-[#D4D4D8]">
                  <IdeFileGlyph fileName={activeFile.name} />
                  <span className="max-w-[130px] truncate">{activeFile.name}</span>
                  <span className="text-[10px] text-[#7A7A82]">
                    {editorSelection
                      ? `L${editorSelection.startLine}-${editorSelection.endLine}`
                      : 'Current'}
                  </span>
                </span>
              )}

              {pinnedContextPaths.map((p) => {
                const name = p.split('/').pop() || p;
                return (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1 rounded-[5px] border border-[#2A2A2E] bg-[#1B1B1E] px-1.5 py-0.5 text-[#D4D4D8]"
                  >
                    <IdeFileGlyph fileName={name} />
                    <span className="max-w-[100px] truncate">{name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPinnedContextPaths((prev) => prev.filter((item) => item !== p))
                      }
                      className="text-[#7A7A82] hover:text-[#F4F4F5] cursor-pointer"
                    >
                      <IconX size={10} />
                    </button>
                  </span>
                );
              })}

              {mentionPickerOpen && (
                <div className="absolute left-3 top-full z-40 mt-1 w-[240px] rounded-lg border border-[#2A2A2E] bg-[#1A1A1D] p-1 shadow-xl">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#7A7A82]">
                    Attach File Context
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
                            setPinnedContextPaths((prev) =>
                              prev.includes(item.path) ? prev : [...prev, item.path],
                            );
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

            {/* Chat Stream */}
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 select-text">
              {renderedMessages.length > 0 ? (
                <div className="space-y-3">
                  {renderedMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-lg px-3 py-2 text-[12.5px] leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'border border-[#2A2A2E] bg-[#1C1C20] text-[#F4F4F5]'
                          : 'text-[#CCCCCC]'
                      }`}
                    >
                      {msg.text}
                    </div>
                  ))}
                  {isGatewayStreaming && (
                    <div className="flex items-center gap-1.5 px-2 text-[11px] text-[#7A7A82]">
                      <IconLoader2 size={12} className="animate-spin" />
                      <span>Thinking...</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-full flex-col justify-end pb-2">
                  <div className="flex flex-col gap-1.5">
                    {[
                      'Explain the active file and its architecture',
                      'Find potential bugs or edge cases',
                      'Refactor for cleaner types and readability',
                    ].map((promptText) => (
                      <button
                        key={promptText}
                        type="button"
                        onClick={() => setAiDraft(promptText)}
                        className="rounded-md border border-[#242426] bg-[#18181B] px-2.5 py-2 text-left text-[11.5px] text-[#9E9EA6] transition-colors hover:border-[#323238] hover:bg-[#1E1E22] hover:text-[#E4E4E7] cursor-pointer"
                      >
                        {promptText}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Refined Cursor-style Composer: Model Name + Reasoning Level + STT Mic + Send */}
            <form
              onSubmit={(e) => void handleSendAiPrompt(e)}
              className="shrink-0 p-2.5 pt-1"
            >
              <div className="relative flex flex-col gap-2 rounded-lg border border-[#2A2A2E] bg-[#1B1B1E] px-2.5 py-2 transition-colors focus-within:border-[#3E3E46]">
                <textarea
                  rows={2}
                  value={aiDraft}
                  onChange={(e) => setAiDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendAiPrompt();
                    }
                  }}
                  placeholder={voice.isRecording ? t('composer.voice.recording') : 'Plan, search, build anything...'}
                  className="w-full resize-none bg-transparent text-[12.5px] leading-relaxed text-[#F4F4F5] placeholder:text-[#6E6E77] focus:outline-none"
                />

                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                  {/* Left: Active Model Name + Reasoning Level Selector */}
                  <div className="flex min-w-0 items-center gap-1">
                    <div className="relative min-w-0">
                      <button
                        type="button"
                        data-testid="ide-model-selector-btn"
                        onClick={() => {
                          setIsEffortOpen(false);
                          setIsModelOpen((v) => !v);
                        }}
                        className="inline-flex h-6 max-w-[140px] items-center gap-1 rounded-[5px] px-1.5 text-[11.5px] font-medium text-[#CCCCCC] hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
                        title={t('composer.modelHint')}
                      >
                        <span className="truncate">{modelDisplayName}</span>
                        <IconChevronDown size={11} className="shrink-0 text-[#7A7A82]" />
                      </button>

                      {isModelOpen && (
                        <div className="absolute bottom-full left-0 mb-2 z-50">
                          <ModelSelectorPopover
                            currentModelId={selectedModel.id}
                            currentEffort={effort}
                            onSelectModel={(m) => {
                              void updateSelectedModel(m);
                            }}
                            onSelectEffort={(eff) => {
                              void updateEffortLevel(eff);
                            }}
                            onClose={() => setIsModelOpen(false)}
                          />
                        </div>
                      )}
                    </div>

                    <span className="text-[#3A3A40]">·</span>

                    <div className="relative shrink-0">
                      <button
                        type="button"
                        data-testid="ide-effort-selector-btn"
                        onClick={() => {
                          setIsModelOpen(false);
                          setIsEffortOpen((v) => !v);
                        }}
                        className="inline-flex h-6 items-center gap-1 rounded-[5px] px-1.5 text-[11.5px] text-[#9E9EA6] hover:bg-white/[0.06] hover:text-[#E4E4E7] transition-colors cursor-pointer"
                        title={t('effort.selector.hint')}
                      >
                        <IconBrain size={12} stroke={1.6} className="shrink-0 text-[#7A7A82]" />
                        <span>{formatEffortLabel(effort, t)}</span>
                        <IconChevronDown size={11} className="shrink-0 text-[#7A7A82]" />
                      </button>

                      {isEffortOpen && (
                        <div className="absolute bottom-full left-0 mb-2 z-50">
                          <EffortPopover
                            currentEffort={effort}
                            onSelectEffort={(lvl) => {
                              void updateEffortLevel(lvl);
                              setIsEffortOpen(false);
                            }}
                            onClose={() => setIsEffortOpen(false)}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Real Gateway STT Mic + Send */}
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={voice.isTranscribing}
                      onClick={() => void voice.toggle()}
                      aria-label={voice.isRecording ? 'Stop dictation' : t('composer.voice')}
                      className={`inline-flex size-6 items-center justify-center rounded-full transition-colors cursor-pointer ${
                        voice.isRecording
                          ? 'bg-zv-danger/20 text-zv-danger animate-pulse'
                          : 'text-[#85858D] hover:bg-white/[0.08] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {voice.isTranscribing ? (
                        <IconLoader2 size={13} className="animate-spin" />
                      ) : voice.isRecording ? (
                        <IconPlayerStop size={12} />
                      ) : (
                        <IconMicrophone size={13.5} stroke={1.7} />
                      )}
                    </button>
                    <button
                      type="submit"
                      disabled={!aiDraft.trim() || isSendingAi}
                      aria-label={t('conversations.send')}
                      className="inline-flex size-6 items-center justify-center rounded-full bg-[#E4E4E7] text-[#141414] transition-opacity hover:opacity-90 disabled:opacity-25 cursor-pointer"
                    >
                      <IconArrowUp size={13.5} stroke={2.2} />
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </aside>
        </>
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

            <div className="max-h-[260px] overflow-y-auto p-1.5">
              {quickOpenItems.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    const existing = openFiles.find((f) => f.path === item.path);
                    if (existing) selectActiveTab(existing.path);
                    else void openFileInEditor(item.path);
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
