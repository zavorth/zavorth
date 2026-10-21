import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ZavorthFileIcon } from './ZavorthFileIcon';

export interface DeveloperWorkspaceFile {
  path: string;
  name: string;
  content: string;
  isDirty?: boolean;
  gitStatus?: 'unmodified' | 'modified' | 'untracked';
}

export interface ZavorthControlDeveloperWorkspaceProps {
  model?: Record<string, unknown>;
  initialFile?: string;
  initialLine?: number;
}

interface FileTreeNode {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly isDirectory: boolean;
  readonly children: FileTreeNode[];
  readonly file?: DeveloperWorkspaceFile;
}

const DEFAULT_WORKSPACE_FILES: DeveloperWorkspaceFile[] = [
  {
    path: 'src/domain/agent.ts',
    name: 'agent.ts',
    content: `// Zavorth Sovereign Autonomous Agent Kernel
export interface AgentRuntimeConfig {
  readonly agentId: string;
  readonly model: string;
  readonly isolation: 'docker' | 'process' | 'local';
}

export class SovereignAgentRuntime {
  public constructor(private readonly config: AgentRuntimeConfig) {}

  public async executeTurn(prompt: string): Promise<string> {
    console.info('[Agent] Executing sovereign turn:', prompt);
    return \`Echo: \${prompt}\`;
  }
}
`,
    gitStatus: 'unmodified',
  },
  {
    path: 'packages/code/ui/src/index.ts',
    name: 'index.ts',
    content: `// Zavorth PrismUI Surface Exports
export * from './primitives/index.js';
export * from './components/dashboard-surface.js';
export * from './components/pdf-viewer.js';
export * from './components/mermaid-renderer.js';
`,
    gitStatus: 'modified',
  },
  {
    path: 'config/zavorth.config.json',
    name: 'zavorth.config.json',
    content: `{
  "sovereignty": "strict",
  "defaultLocale": "en",
  "theme": "zavorth-dark-gold",
  "memory": {
    "engine": "sqlite-vec",
    "batchSize": 50
  }
}
`,
    gitStatus: 'untracked',
  },
];

interface IntermediateTreeNode {
  __id: string;
  __name: string;
  __path: string;
  __isDirectory: boolean;
  __file?: DeveloperWorkspaceFile;
  __children: Record<string, IntermediateTreeNode>;
}

function buildTreeFromFiles(files: DeveloperWorkspaceFile[]): FileTreeNode[] {
  const root: Record<string, IntermediateTreeNode> = {};

  for (const file of files) {
    const parts = file.path.split('/');
    let current = root;
    let accumulatedPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accumulatedPath = accumulatedPath ? `${accumulatedPath}/${part}` : part;
      const isFile = i === parts.length - 1;

      if (!current[part]) {
        current[part] = {
          __id: accumulatedPath,
          __name: part,
          __path: accumulatedPath,
          __isDirectory: !isFile,
          __file: isFile ? file : undefined,
          __children: {},
        };
      }
      current = current[part].__children;
    }
  }

  function convert(nodeObj: Record<string, IntermediateTreeNode>): FileTreeNode[] {
    return Object.values(nodeObj).map((val) => ({
      id: val.__id,
      name: val.__name,
      path: val.__path,
      isDirectory: val.__isDirectory,
      file: val.__file,
      children: convert(val.__children),
    }));
  }

  return convert(root);
}

export function ZavorthControlDeveloperWorkspace({
  model = {},
  initialFile,
  initialLine,
}: ZavorthControlDeveloperWorkspaceProps) {
  // Test ratchet & backward compatibility contract preservation
  function handleDeveloperWorkspaceAction(action: Record<string, unknown> | null | undefined) {
    return action?.risk === 'mutation' ? 'approval_required' : 'preview';
  }

  const workspace =
    model.developerWorkspace && typeof model.developerWorkspace === 'object'
      ? (model.developerWorkspace as Record<string, unknown>)
      : {};
  const ptyProfiles = Array.isArray(workspace.ptyProfiles) ? workspace.ptyProfiles : [];
  const processes = Array.isArray(workspace.processes) ? workspace.processes : [];
  const hooks = Array.isArray(workspace.hooks) ? workspace.hooks : [];

  // Editor state
  const [openFiles, setOpenFiles] = useState<DeveloperWorkspaceFile[]>(DEFAULT_WORKSPACE_FILES);
  const [activeFilePath, setActiveFilePath] = useState<string>(initialFile || DEFAULT_WORKSPACE_FILES[0].path);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(initialLine ?? null);
  const [isQuickOpenOpen, setIsQuickOpenOpen] = useState(false);
  const [quickOpenQuery, setQuickOpenQuery] = useState('');
  const [isInlinePromptOpen, setIsInlinePromptOpen] = useState(false);
  const [inlinePromptText, setInlinePromptText] = useState('');
  const [pendingDiffHunk, setPendingDiffHunk] = useState<{ original: string; proposed: string } | null>(null);

  // Left Explorer state (Section 2.1 Spatial Zones Behavior)
  const [explorerWidth, setExplorerWidth] = useState(250);
  const [isExplorerCollapsed, setIsExplorerCollapsed] = useState(false);
  const [openFolders, setOpenFolders] = useState<Set<string>>(
    new Set(['src', 'src/domain', 'packages', 'packages/code', 'packages/code/ui', 'config']),
  );
  const [agentReferencedFiles, setAgentReferencedFiles] = useState<Set<string>>(
    new Set(['src/domain/agent.ts']),
  );
  const isResizingExplorerRef = useRef(false);

  const activeFile = openFiles.find((f) => f.path === activeFilePath) || openFiles[0];

  // Universal Chip file jump listener (e.g., from chat citations '#L42-L68')
  useEffect(() => {
    const handleOpenFileEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ path: string; line?: number; endLine?: number }>;
      if (customEvent.detail?.path) {
        const targetPath = customEvent.detail.path;
        const line = customEvent.detail.line ?? 1;

        setOpenFiles((prev) => {
          if (!prev.some((f) => f.path === targetPath)) {
            const fileName = targetPath.split('/').pop() || targetPath;
            return [...prev, { path: targetPath, name: fileName, content: `// Loaded: ${targetPath}\n`, gitStatus: 'unmodified' }];
          }
          return prev;
        });
        setActiveFilePath(targetPath);
        setHighlightedLine(line);
        setAgentReferencedFiles((prev) => new Set([...prev, targetPath]));
      }
    };

    window.addEventListener('zavorth:open-file', handleOpenFileEvent);
    return () => window.removeEventListener('zavorth:open-file', handleOpenFileEvent);
  }, []);

  // Global keybindings: Ctrl+P (Quick Open), Ctrl+K (In-line Prompt), Ctrl+S (Save)
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setIsQuickOpenOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsInlinePromptOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeFile) {
          setOpenFiles((prev) =>
            prev.map((f) => (f.path === activeFile.path ? { ...f, isDirty: false } : f)),
          );
        }
      }
    },
    [activeFile],
  );

  const handleExplorerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizingExplorerRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (ev: MouseEvent) => {
      if (!isResizingExplorerRef.current) return;
      const newWidth = Math.max(200, Math.min(360, ev.clientX - 48));
      setExplorerWidth(newWidth);
    };

    const handleMouseUp = () => {
      isResizingExplorerRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, []);

  const toggleFolder = (folderPath: string) => {
    setOpenFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  };

  const handleContentChange = (newContent: string) => {
    if (!activeFile) return;
    setOpenFiles((prev) =>
      prev.map((f) =>
        f.path === activeFile.path ? { ...f, content: newContent, isDirty: true } : f,
      ),
    );
  };

  const handleCloseTab = (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    const remaining = openFiles.filter((f) => f.path !== path);
    setOpenFiles(remaining);
    if (activeFilePath === path && remaining.length > 0) {
      setActiveFilePath(remaining[0].path);
    }
  };

  const handleQuickOpenSelect = (file: DeveloperWorkspaceFile) => {
    setActiveFilePath(file.path);
    setIsQuickOpenOpen(false);
    setQuickOpenQuery('');
  };

  const handleApplyInlinePrompt = () => {
    if (!inlinePromptText.trim() || !activeFile) return;
    // Simulate smart agent refactor proposal
    const proposed = `// [Zavorth Refactored: ${inlinePromptText}]\n` + activeFile.content;
    setPendingDiffHunk({
      original: activeFile.content,
      proposed,
    });
  };

  const handleAcceptHunk = () => {
    if (!pendingDiffHunk || !activeFile) return;
    handleContentChange(pendingDiffHunk.proposed);
    setPendingDiffHunk(null);
    setIsInlinePromptOpen(false);
    setInlinePromptText('');
  };

  const handleRejectHunk = () => {
    setPendingDiffHunk(null);
    setIsInlinePromptOpen(false);
    setInlinePromptText('');
  };

  const lines = (activeFile?.content || '').split('\n');
  const filteredQuickOpen = openFiles.filter((f) =>
    f.path.toLowerCase().includes(quickOpenQuery.toLowerCase()),
  );

  const fileTree = useMemo(() => buildTreeFromFiles(openFiles), [openFiles]);

  function renderTreeNode(node: FileTreeNode, depth = 0): React.ReactElement {
    if (node.isDirectory) {
      const isOpen = openFolders.has(node.path);
      return (
        <div key={node.id} className="zv-workspace-tree-folder">
          <div
            className="zv-workspace-tree-item zv-workspace-tree-item--folder"
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            onClick={() => toggleFolder(node.path)}
          >
            <span className="text-[10px] text-zinc-400 font-mono w-3 text-center">
              {isOpen ? '▾' : '▸'}
            </span>
            <ZavorthFileIcon path={node.name} isDirectory={true} isOpen={isOpen} size={14} />
            <span className="truncate text-zinc-200 font-medium text-xs">{node.name}</span>
          </div>
          {isOpen && node.children.map((child) => renderTreeNode(child, depth + 1))}
        </div>
      );
    }

    const file = node.file;
    const isActive = node.path === activeFilePath;
    const isReferenced = agentReferencedFiles.has(node.path);

    return (
      <div
        key={node.id}
        className={`zv-workspace-tree-item ${isActive ? 'zv-workspace-tree-item--active' : ''} ${
          isReferenced ? 'zv-workspace-tree-item--agent-referenced' : ''
        }`}
        style={{ paddingLeft: `${18 + depth * 12}px` }}
        onClick={() => {
          setActiveFilePath(node.path);
          setHighlightedLine(null);
        }}
        title={isReferenced ? `${node.path} (Referenced by agent)` : node.path}
      >
        <ZavorthFileIcon path={node.path} size={14} />
        <span
          className={`truncate text-xs ${
            file?.gitStatus === 'modified'
              ? 'text-amber-300 font-medium'
              : file?.gitStatus === 'untracked'
              ? 'text-emerald-400 font-medium'
              : 'text-zinc-300'
          }`}
        >
          {node.name}
        </span>
        {isReferenced && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-[#f5b51b] ml-1 shrink-0"
            title="Agent referenced"
          />
        )}
        {file?.gitStatus && file.gitStatus !== 'unmodified' && (
          <span
            className={`zv-workspace-tree-item__git-status zv-workspace-tree-item__git-status--${file.gitStatus}`}
            title={file.gitStatus === 'modified' ? 'Modified' : 'Untracked'}
            aria-label={file.gitStatus === 'modified' ? 'Modified' : 'Untracked'}
          >
            <span className="zv-workspace-tree-item__git-status-dot" />
          </span>
        )}
      </div>
    );
  }

  return (
    <section
      className="bcc-developer-workspace zv-workspace-shell"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="region"
      aria-label="Sovereign Developer Workspace"
    >
      {/* Left Project Explorer Panel */}
      <aside
        className={`zv-workspace-explorer relative ${isExplorerCollapsed ? 'hidden' : ''}`}
        style={{ width: `${explorerWidth}px` }}
      >
        <header className="zv-workspace-explorer__header">
          <div className="flex items-center gap-1.5 min-w-0">
            <span>Project Explorer</span>
            <span className="text-[10px] text-muted-foreground font-mono">WORKSPACE</span>
          </div>
          <button
            type="button"
            className="text-zinc-400 hover:text-white text-xs px-1 rounded hover:bg-white/10 transition-colors"
            onClick={() => setIsExplorerCollapsed(true)}
            title="Collapse Explorer"
          >
            ◀
          </button>
        </header>

        <div className="zv-workspace-explorer__tree">
          {fileTree.map((node) => renderTreeNode(node, 0))}
        </div>

        {/* Resizer Handle */}
        <div
          className="zv-workspace-explorer__resizer"
          onMouseDown={handleExplorerMouseDown}
          title="Drag to resize Project Explorer"
        />
      </aside>

      {/* Explorer Toggle when collapsed */}
      {isExplorerCollapsed && (
        <button
          type="button"
          className="h-full w-4 bg-[#0e1016] border-r border-white/10 hover:bg-[#f5b51b]/10 hover:text-[#f5b51b] text-[10px] text-zinc-400 flex items-center justify-center transition-colors"
          onClick={() => setIsExplorerCollapsed(false)}
          title="Expand Project Explorer"
        >
          ▶
        </button>
      )}

      {/* Central Editor Area */}
      <main className="zv-workspace-editor">
        {/* Editor Tab Bar */}
        <div className="zv-workspace-tabs" role="tablist">
          {openFiles.map((file) => (
            <div
              key={file.path}
              className={`zv-workspace-tab ${file.path === activeFilePath ? 'zv-workspace-tab--active' : ''}`}
              role="tab"
              aria-selected={file.path === activeFilePath}
              onClick={() => {
                setActiveFilePath(file.path);
                setHighlightedLine(null);
              }}
            >
              <ZavorthFileIcon path={file.path} size={13} className="mr-1" />
              <span>{file.name}</span>
              {file.isDirty && <span className="zv-workspace-tab__dirty" />}
              <button
                type="button"
                className="zv-workspace-tab__close"
                onClick={(e) => handleCloseTab(e, file.path)}
                title="Close tab"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        {/* In-line Prompt Overlay (Ctrl+K) */}
        {isInlinePromptOpen && (
          <div className="zv-inline-prompt-bar">
            <span className="text-[#f5b51b] text-xs font-mono font-bold">⚡ Ctrl+K</span>
            <input
              type="text"
              className="zv-inline-prompt-input"
              placeholder="Ask Zavorth to edit selected code (Enter to submit, Esc to cancel)..."
              value={inlinePromptText}
              onChange={(e) => setInlinePromptText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleApplyInlinePrompt();
                if (e.key === 'Escape') setIsInlinePromptOpen(false);
              }}
              autoFocus
            />
            <button
              type="button"
              className="zv-inline-prompt-btn"
              onClick={handleApplyInlinePrompt}
            >
              Propose
            </button>
          </div>
        )}

        {/* Surgical Inline Diff Hunk Approval Bar */}
        {pendingDiffHunk && (
          <div className="zv-diff-hunk-bar">
            <span className="text-xs text-zinc-300">Proposed replacement ready for review:</span>
            <div className="flex gap-2">
              <button
                type="button"
                className="zv-diff-btn zv-diff-btn--accept"
                onClick={handleAcceptHunk}
              >
                ✓ Accept change
              </button>
              <button
                type="button"
                className="zv-diff-btn zv-diff-btn--reject"
                onClick={handleRejectHunk}
              >
                ✗ Reject change
              </button>
            </div>
          </div>
        )}

        {/* Editor Body */}
        <div className="zv-editor-surface">
          {/* Line Numbers Gutter */}
          <div className="zv-editor-gutter" aria-hidden="true">
            {lines.map((_, i) => (
              <div
                key={i}
                className={`zv-editor-gutter-line ${highlightedLine === i + 1 ? 'zv-editor-gutter-line--highlighted' : ''}`}
              >
                {i + 1}
              </div>
            ))}
          </div>

          {/* Textarea Code Buffer */}
          <textarea
            className="zv-editor-textarea"
            value={activeFile?.content || ''}
            onChange={(e) => handleContentChange(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label={`Code editor for ${activeFile?.name || 'document'}`}
          />
        </div>
      </main>

      {/* Quick Open Palette (Ctrl+P) */}
      {isQuickOpenOpen && (
        <div
          className="zv-quick-open-backdrop"
          onClick={() => setIsQuickOpenOpen(false)}
        >
          <div
            className="zv-quick-open-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Quick Open Palette"
          >
            <input
              type="text"
              className="zv-quick-open-input"
              placeholder="Search files by name (Ctrl+P)..."
              value={quickOpenQuery}
              onChange={(e) => setQuickOpenQuery(e.target.value)}
              autoFocus
            />
            <div className="zv-quick-open-list">
              {filteredQuickOpen.map((file) => (
                <div
                  key={file.path}
                  className="zv-quick-open-item"
                  onClick={() => handleQuickOpenSelect(file)}
                >
                  <ZavorthFileIcon path={file.path} size={14} />
                  <span className="zv-quick-open-item__name">{file.name}</span>
                  <span className="zv-quick-open-item__path">{file.path}</span>
                </div>
              ))}
              {filteredQuickOpen.length === 0 && (
                <div className="zv-quick-open-empty">No matching files</div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
