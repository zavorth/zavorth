import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowUp,
  IconChevronDown,
  IconChevronRight,
  IconCode,
  IconDeviceFloppy,
  IconFile,
  IconFileCode,
  IconFilePlus,
  IconFiles,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconGitBranch,
  IconLoader2,
  IconMessageCircle,
  IconMicrophone,
  IconPlayerStop,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTerminal2,
  IconX,
} from '@tabler/icons-react';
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
import { activeWorkspaceStore, promptOpenProjectFolder } from '@/core/session/SessionBus';
import type { FileTreeNode } from '../../../../electron/bridge/IpcContracts';
import { useVoiceDictation } from '@/core/voice/useVoiceDictation';
import { ZavorthCodeEditor } from './ZavorthCodeEditor';
import { TerminalPane } from '../workspace/TerminalPane';
import { ChangesPane } from '../workspace/ChangesPane';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { activeSessionIdStore } from '@/core/session/SessionBus';
import { chatSessionIdStore } from '@/core/gateway/GatewayStores';

export interface IdeWorkspaceViewProps {
  readonly onExitIdeMode: () => void;
}

interface OutlineSymbol {
  readonly name: string;
  readonly kind: string;
  readonly line: number;
}

function extractOutlineSymbols(content: string): readonly OutlineSymbol[] {
  const results: OutlineSymbol[] = [];
  const lines = content.split('\n');
  const pattern =
    /^\s*(?:export\s+)?(?:async\s+)?(function|class|interface|type|const|def|fn|struct)\s+([A-Za-z0-9_$]+)/;
  for (let i = 0; i < lines.length; i += 1) {
    const m = (lines[i] ?? '').match(pattern);
    if (m?.[1] && m?.[2]) {
      results.push({ kind: m[1], name: m[2], line: i + 1 });
    }
  }
  return results.slice(0, 40);
}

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
        style={{ paddingLeft: `${10 + depth * 13}px` }}
        className={`flex h-6 w-full items-center gap-1.5 pr-2 text-left text-[12px] transition-colors cursor-pointer ${
          isSelected
            ? 'bg-zv-accent/16 text-zv-primary font-medium'
            : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
        }`}
      >
        {isDir ? (
          <>
            {expanded ? (
              <IconChevronDown size={12} className="shrink-0 text-zv-muted" />
            ) : (
              <IconChevronRight size={12} className="shrink-0 text-zv-muted" />
            )}
            <IconFolder size={13} className="shrink-0 text-zv-muted" />
          </>
        ) : (
          <>
            <span className="w-3 shrink-0" />
            <IconFileCode size={13} className="shrink-0 text-indigo-400/80" />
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
 * Cursor-grade coupled Zavorth IDE Mode.
 * Full-width 3-column layout with smoothly draggable resize handles:
 * Left: File Explorer + Outline | Center: Tabbed ZavorthCodeEditor (CodeMirror 6+ Monaco parity) + Resizable Bottom Terminal | Right: Clean AI Agent Chat Sidebar.
 */
export const IdeWorkspaceView: React.FC<IdeWorkspaceViewProps> = ({ onExitIdeMode }) => {
  const fileTree = useStore(fileTreeStore);
  const openFiles = useStore(openFilesStore);
  const activeFile = useStore(activeFileStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const chatSessionId = useStore(chatSessionIdStore);
  const [ideMessages, setIdeMessages] = useState<
    readonly { readonly id: string; readonly role: 'user' | 'assistant'; readonly text: string }[]
  >([]);

  // Resizable panel dimensions
  const [explorerWidth, setExplorerWidth] = useState(244);
  const [chatWidth, setChatWidth] = useState(356);
  const [terminalHeight, setTerminalHeight] = useState(195);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(true);

  const [leftTab, setLeftTab] = useState<'files' | 'search' | 'git'>('files');
  const [bottomTab, setBottomTab] = useState<'terminal' | 'problems' | 'output'>('terminal');
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [creatingKind, setCreatingKind] = useState<'file' | 'folder' | null>(null);
  const [createName, setCreateName] = useState('');

  // Compact AI Sidebar composer state
  const [aiDraft, setAiDraft] = useState('');
  const [isSendingAi, setIsSendingAi] = useState(false);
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

  const outlineSymbols = useMemo(
    () => (activeFile ? extractOutlineSymbols(activeFile.content) : []),
    [activeFile],
  );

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
          setExplorerWidth(Math.max(170, Math.min(440, initExplorer + (ev.clientX - startX))));
        } else if (axis === 'chat') {
          setChatWidth(Math.max(280, Math.min(560, initChat - (ev.clientX - startX))));
        } else {
          setTerminalHeight(Math.max(110, Math.min(460, initTerm - (ev.clientY - startY))));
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

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = createName.trim();
    if (!clean || !creatingKind) return;
    if (creatingKind === 'file') {
      openFilesStore.set([
        ...openFiles,
        {
          path: clean,
          name: clean.split('/').pop() || clean,
          content: '',
          savedContent: '',
          language: clean.split('.').pop() || 'plaintext',
          isDirty: true,
          isPinned: true,
          diskModifiedExternally: false,
        },
      ]);
      selectActiveTab(clean);
    } else {
      void desktopBridge.sendIpc('zavorth:files:create-folder', { path: clean }).catch(() => {});
      void loadWorkspaceFileTree();
    }
    setCreateName('');
    setCreatingKind(null);
  };

  const handleNewScratchFile = () => {
    const name = `SwarmCoordinator-${openFiles.length + 1}.ts`;
    openFilesStore.set([
      ...openFiles,
      {
        path: `src/${name}`,
        name,
        content: '// Press Ctrl+F to find, Ctrl+G to go to line, Ctrl+S to save\n',
        savedContent: '',
        language: 'typescript',
        isDirty: true,
        isPinned: true,
        diskModifiedExternally: false,
      },
    ]);
    selectActiveTab(`src/${name}`);
  };

  const handleSendAiPrompt = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = aiDraft.trim();
    if (!text || isSendingAi) return;
    const contextPrefix = activeFile ? `[Active file: ${activeFile.path}]\n` : '';
    setAiDraft('');
    setIdeMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);
    setIsSendingAi(true);
    try {
      const client = getRendererGatewayClient();
      const sid = chatSessionId || activeSessionId;
      if (client && sid && typeof client.sendSessionMessage === 'function') {
        await client.sendSessionMessage({ sessionId: sid, content: `${contextPrefix}${text}` });
      }
    } catch (err: unknown) {
      console.warn('[IdeWorkspaceView] Failed to send chat prompt:', err);
    } finally {
      setIsSendingAi(false);
    }
  };

  return (
    <div
      data-testid="zavorth-ide-workspace"
      className="flex h-full w-full min-h-0 overflow-hidden bg-zv-canvas text-zv-primary select-none"
    >
      {/* 1. LEFT COLUMN: CURSOR-STYLE FILE EXPLORER (RESIZABLE) */}
      {explorerOpen && (
        <>
          <aside
            data-testid="ide-file-explorer"
            style={{ width: `${explorerWidth}px` }}
            className="flex h-full shrink-0 flex-col overflow-hidden bg-zv-sunken/35"
          >
            {/* Top Activity Icon Strip */}
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-zv-line/70 px-2">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setLeftTab('files')}
                  title="Explorer"
                  className={`inline-flex size-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    leftTab === 'files'
                      ? 'bg-zv-raised text-zv-primary'
                      : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  <IconFiles size={14} stroke={1.7} />
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('search')}
                  title="Search"
                  className={`inline-flex size-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    leftTab === 'search'
                      ? 'bg-zv-raised text-zv-primary'
                      : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  <IconSearch size={14} stroke={1.7} />
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('git')}
                  title="Source Control"
                  className={`inline-flex size-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
                    leftTab === 'git'
                      ? 'bg-zv-raised text-zv-primary'
                      : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  <IconGitBranch size={14} stroke={1.7} />
                </button>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setCreatingKind('file')}
                  title="New File"
                  className="inline-flex size-6 items-center justify-center rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <IconFilePlus size={13.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingKind('folder')}
                  title="New Folder"
                  className="inline-flex size-6 items-center justify-center rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <IconFolderPlus size={13.5} />
                </button>
                <button
                  type="button"
                  onClick={() => void loadWorkspaceFileTree()}
                  title="Refresh"
                  className="inline-flex size-6 items-center justify-center rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <IconRefresh size={13} />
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
                  placeholder="Search files..."
                  className="h-7 w-full rounded-md border border-zv-line bg-zv-canvas px-2 text-[11.5px] text-zv-primary placeholder:text-zv-muted focus:border-zv-accent focus:outline-none"
                />
                <div className="flex-1 overflow-y-auto text-[11.5px] text-zv-muted">
                  {fileTree
                    .flatMap((n) => (n.children ? [n, ...n.children] : [n]))
                    .filter(
                      (n) =>
                        n.type === 'file' &&
                        (!searchQuery.trim() ||
                          n.name.toLowerCase().includes(searchQuery.trim().toLowerCase())),
                    )
                    .map((n) => (
                      <button
                        key={n.path}
                        type="button"
                        onClick={() => void openFileInEditor(n.path)}
                        className="flex h-6 w-full items-center gap-1.5 rounded px-1.5 text-left text-zv-secondary hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                      >
                        <IconFile size={12} className="shrink-0 text-zv-muted" />
                        <span className="truncate">{n.name}</span>
                      </button>
                    ))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex h-7 shrink-0 items-center justify-between px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-zv-muted">
                  <span className="truncate">{activeWorkspace?.name || 'WORKSPACE'}</span>
                </div>

                {creatingKind && (
                  <form onSubmit={(e) => void handleCreateEntry(e)} className="px-2 pb-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={createName}
                      onChange={(e) => setCreateName(e.target.value)}
                      onBlur={() => setCreatingKind(null)}
                      placeholder={creatingKind === 'file' ? 'filename.ts' : 'folder-name'}
                      className="h-6 w-full rounded border border-zv-accent bg-zv-canvas px-2 text-[11.5px] text-zv-primary focus:outline-none"
                    />
                  </form>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto py-1">
                  {fileTree.length === 0 ? (
                    <div className="flex flex-col gap-2.5 px-3 py-4 text-[11.5px] text-zv-muted">
                      <p className="leading-relaxed">No folder opened in this workspace yet.</p>
                      <button
                        type="button"
                        onClick={() => void promptOpenProjectFolder()}
                        className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-md bg-zv-accent px-3 text-[11.5px] font-medium text-white hover:opacity-90 cursor-pointer"
                      >
                        <IconFolderOpen size={13} />
                        <span>Open Folder</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleNewScratchFile}
                        className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-zv-line bg-zv-raised px-3 text-[11.5px] text-zv-secondary hover:text-zv-primary cursor-pointer"
                      >
                        <IconFilePlus size={13} />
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

                {/* Cursor-style Collapsible OUTLINE Footer */}
                <div className="shrink-0 border-t border-zv-line/70">
                  <button
                    type="button"
                    onClick={() => setOutlineOpen((v) => !v)}
                    className="flex h-7 w-full items-center gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-zv-muted hover:text-zv-primary cursor-pointer"
                  >
                    {outlineOpen ? <IconChevronDown size={11} /> : <IconChevronRight size={11} />}
                    <span>Outline</span>
                  </button>
                  {outlineOpen && (
                    <div className="max-h-[120px] overflow-y-auto px-2 pb-2">
                      {outlineSymbols.length === 0 ? (
                        <div className="px-2 py-1 text-[10.5px] text-zv-muted/75">No symbols</div>
                      ) : (
                        outlineSymbols.map((sym) => (
                          <div
                            key={`${sym.line}-${sym.name}`}
                            className="flex items-center justify-between gap-2 rounded px-1.5 py-0.5 text-[11px] text-zv-secondary hover:bg-zv-hover"
                          >
                            <span className="truncate font-mono">{sym.name}</span>
                            <span className="shrink-0 font-mono text-[9.5px] text-zv-muted">
                              :{sym.line}
                            </span>
                          </div>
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
            className="w-[3px] shrink-0 cursor-col-resize bg-zv-line/65 transition-colors hover:bg-zv-accent"
          />
        </>
      )}

      {/* 2. CENTER COLUMN: TABBED CODE EDITOR + VERTICALLY RESIZABLE TERMINAL */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-zv-canvas">
        {/* Editor Tab Strip */}
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-zv-line/70 bg-zv-sunken/30">
          <div className="flex h-full min-w-0 flex-1 items-center overflow-x-auto">
            {openFiles.map((tab) => {
              const isActive = activeFile?.path === tab.path;
              return (
                <div
                  key={tab.path}
                  onClick={() => selectActiveTab(tab.path)}
                  className={`group flex h-full shrink-0 items-center gap-1.5 border-r border-zv-line/60 px-3 text-[11.5px] transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-zv-canvas text-zv-primary border-t-2 border-t-zv-accent'
                      : 'text-zv-muted hover:bg-zv-hover/50 hover:text-zv-secondary'
                  }`}
                >
                  <IconFileCode size={13} className="shrink-0 text-indigo-400/80" />
                  <span className="max-w-[150px] truncate">{tab.name}</span>
                  {tab.isDirty && <span className="size-1.5 rounded-full bg-amber-400" />}
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      closeFileTab(tab.path);
                    }}
                    className="inline-flex size-4 items-center justify-center rounded opacity-60 hover:bg-zv-hover hover:opacity-100 cursor-pointer"
                    aria-label={`Close ${tab.name}`}
                  >
                    <IconX size={11} />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              data-testid="ide-new-scratch-tab"
              onClick={handleNewScratchFile}
              title="New File"
              className="inline-flex h-full w-8 shrink-0 items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
            >
              <IconPlus size={13} />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1 px-2">
            {activeFile?.isDirty && (
              <button
                type="button"
                onClick={() => void saveFileWithConflictCheck(activeFile.path, activeFile.content)}
                className="inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                title="Save (Ctrl+S)"
              >
                <IconDeviceFloppy size={13} />
                <span>Save</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setExplorerOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded cursor-pointer ${
                explorerOpen ? 'text-zv-primary bg-zv-raised' : 'text-zv-muted hover:text-zv-primary'
              }`}
              title="Toggle Explorer"
            >
              <IconFiles size={13.5} />
            </button>
            <button
              type="button"
              onClick={() => setTerminalOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded cursor-pointer ${
                terminalOpen ? 'text-zv-primary bg-zv-raised' : 'text-zv-muted hover:text-zv-primary'
              }`}
              title="Toggle Terminal"
            >
              <IconTerminal2 size={13.5} />
            </button>
            <button
              type="button"
              onClick={() => setChatOpen((v) => !v)}
              className={`inline-flex size-6 items-center justify-center rounded cursor-pointer ${
                chatOpen ? 'text-zv-primary bg-zv-raised' : 'text-zv-muted hover:text-zv-primary'
              }`}
              title="Toggle AI Sidebar"
            >
              <IconMessageCircle size={13.5} />
            </button>
          </div>
        </div>

        {/* Center Editor Canvas */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {activeFile ? (
            <ZavorthCodeEditor
              filePath={activeFile.path}
              value={activeFile.content}
              onChange={(next) => updateOpenFileContent(activeFile.path, next)}
              onSave={() => void saveFileWithConflictCheck(activeFile.path, activeFile.content)}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-5 px-6 text-center">
              <div className="flex size-14 items-center justify-center rounded-2xl border border-zv-line/80 bg-zv-sunken/60 text-zv-muted">
                <IconCode size={28} stroke={1.4} />
              </div>
              <div className="flex flex-col gap-2 text-[12px] text-zv-muted w-full max-w-[240px]">
                <button
                  type="button"
                  onClick={handleNewScratchFile}
                  className="flex items-center justify-between rounded-md px-2.5 py-1.5 hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <span>New File</span>
                  <kbd className="rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px]">Ctrl+N</kbd>
                </button>
                <button
                  type="button"
                  onClick={() => void promptOpenProjectFolder()}
                  className="flex items-center justify-between rounded-md px-2.5 py-1.5 hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <span>Open Folder</span>
                  <kbd className="rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px]">Ctrl+O</kbd>
                </button>
                <button
                  type="button"
                  onClick={() => setTerminalOpen((v) => !v)}
                  className="flex items-center justify-between rounded-md px-2.5 py-1.5 hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <span>Toggle Terminal</span>
                  <kbd className="rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px]">Ctrl+J</kbd>
                </button>
                <button
                  type="button"
                  onClick={onExitIdeMode}
                  className="flex items-center justify-between rounded-md px-2.5 py-1.5 hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <span>Back to Chat Mode</span>
                  <kbd className="rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px]">Chat</kbd>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Vertically Resizable Bottom Terminal Panel */}
        {terminalOpen && (
          <>
            <div
              data-testid="ide-resize-terminal"
              onMouseDown={startResize('terminal')}
              className="h-[3px] shrink-0 cursor-row-resize bg-zv-line/65 transition-colors hover:bg-zv-accent"
            />
            <div
              data-testid="ide-terminal-drawer"
              style={{ height: `${terminalHeight}px` }}
              className="flex shrink-0 flex-col overflow-hidden bg-zv-canvas"
            >
              <div className="flex h-7 shrink-0 items-center justify-between border-b border-zv-line/65 px-3 text-[10.5px] font-medium uppercase tracking-wider">
                <div className="flex items-center gap-4">
                  {(['problems', 'output', 'terminal'] as const).map((tabId) => (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => setBottomTab(tabId)}
                      className={`h-7 border-b-2 transition-colors cursor-pointer ${
                        bottomTab === tabId
                          ? 'border-zv-accent text-zv-primary'
                          : 'border-transparent text-zv-muted hover:text-zv-secondary'
                      }`}
                    >
                      {tabId}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setTerminalOpen(false)}
                  className="inline-flex size-5 items-center justify-center rounded text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                  aria-label="Close panel"
                >
                  <IconX size={12} />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">
                {bottomTab === 'terminal' ? (
                  <TerminalPane />
                ) : (
                  <div className="flex h-full items-center justify-center text-[11.5px] text-zv-muted">
                    No {bottomTab} reported in workspace.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 3. RIGHT COLUMN: CLEAN CURSOR-STYLE AI SIDEBAR (RESIZABLE) */}
      {chatOpen && (
        <>
          <div
            data-testid="ide-resize-chat"
            onMouseDown={startResize('chat')}
            className="w-[3px] shrink-0 cursor-col-resize bg-zv-line/65 transition-colors hover:bg-zv-accent"
          />
          <aside
            data-testid="ide-coupled-chat-sidebar"
            style={{ width: `${chatWidth}px` }}
            className="flex h-full shrink-0 flex-col overflow-hidden bg-zv-sunken/30"
          >
            {/* AI Sidebar Header */}
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-zv-line/70 px-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-primary">
                Chat
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAiDraft('')}
                  title="New chat"
                  className="inline-flex size-6 items-center justify-center rounded text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <IconPlus size={13.5} />
                </button>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  title="Close AI Sidebar"
                  className="inline-flex size-6 items-center justify-center rounded text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                >
                  <IconX size={13.5} />
                </button>
              </div>
            </div>

            {/* Active File Context Strip */}
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-zv-line/50 px-3 py-2 text-[10.5px]">
              {activeFile ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-zv-line bg-zv-raised px-2 py-0.5 font-mono text-zv-secondary">
                  <IconFileCode size={11} className="text-indigo-400" />
                  <span className="max-w-[140px] truncate">{activeFile.name}</span>
                  <span className="text-zv-muted">Current File</span>
                </span>
              ) : (
                <span className="text-zv-muted">Workspace context linked to Zavorth Gateway</span>
              )}
            </div>

            {/* Clean Chat Stream (ZERO What-shall-we-build heatmap!) */}
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 select-text">
              {ideMessages.length > 0 ? (
                <div className="space-y-3">
                  {ideMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-xl px-3 py-2 text-[12px] leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-zv-raised border border-zv-line text-zv-primary'
                          : 'text-zv-secondary'
                      }`}
                    >
                      {msg.text}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex h-full flex-col justify-between py-2 text-[12px] text-zv-muted">
                  <div className="space-y-2">
                    <p className="text-zv-secondary font-medium">Zavorth Agent</p>
                    <p className="leading-relaxed text-[11.5px]">
                      Ask anything about your codebase, generate features, or refactor the active file directly.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Sleek Cursor-style Bottom Composer with real Gateway STT Mic */}
            <form
              onSubmit={(e) => void handleSendAiPrompt(e)}
              className="shrink-0 border-t border-zv-line/70 p-2.5"
            >
              <div className="flex flex-col gap-2 rounded-xl border border-zv-line bg-zv-canvas px-3 py-2 focus-within:border-zv-accent/70">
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
                  placeholder={voice.isRecording ? 'Listening...' : 'Plan, search, build anything...'}
                  className="w-full resize-none bg-transparent text-[12px] text-zv-primary placeholder:text-zv-muted/75 focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-zv-sunken px-2 py-0.5 text-[10.5px] font-medium text-zv-secondary">
                    <span>∞ Agent</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={voice.isTranscribing}
                      onClick={() => void voice.toggle()}
                      aria-label={voice.isRecording ? 'Stop dictation' : 'Voice dictation'}
                      className={`inline-flex size-6 items-center justify-center rounded-full transition-colors cursor-pointer ${
                        voice.isRecording
                          ? 'bg-rose-500/20 text-rose-400 animate-pulse'
                          : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                      }`}
                    >
                      {voice.isTranscribing ? (
                        <IconLoader2 size={13} className="animate-spin" />
                      ) : voice.isRecording ? (
                        <IconPlayerStop size={12} />
                      ) : (
                        <IconMicrophone size={13} />
                      )}
                    </button>
                    <button
                      type="submit"
                      disabled={!aiDraft.trim() || isSendingAi}
                      aria-label="Send"
                      className="inline-flex size-6 items-center justify-center rounded-full bg-zv-primary text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-25 cursor-pointer"
                    >
                      <IconArrowUp size={13} stroke={2.2} />
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </aside>
        </>
      )}
    </div>
  );
};
