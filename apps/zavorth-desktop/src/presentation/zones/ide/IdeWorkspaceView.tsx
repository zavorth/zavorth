import React, { useState } from 'react';
import { IconGitBranch, IconLayoutBottombar, IconMessageCircle, IconTerminal2 } from '@tabler/icons-react';
import { FilesPane } from '../workspace/FilesPane';
import { TerminalPane } from '../workspace/TerminalPane';
import { ChangesPane } from '../workspace/ChangesPane';

export interface IdeWorkspaceViewProps {
  readonly chatSidebar: React.ReactNode;
  readonly onExitIdeMode: () => void;
}

/**
 * Coupled Zavorth IDE Mode (agnostic Cursor / Grok Build equivalent).
 * Combines File Explorer + ZavorthCodeEditor (CodeMirror 6 + Monaco parity)
 * + collapsible PTY Terminal + Git Changes alongside the live Zavorth Chat/Agents panel.
 */
export const IdeWorkspaceView: React.FC<IdeWorkspaceViewProps> = ({
  chatSidebar,
  onExitIdeMode,
}) => {
  const [leftSection, setLeftSection] = useState<'files' | 'git'>('files');
  const [isTerminalOpen, setIsTerminalOpen] = useState(true);
  const [isChatOpen, setIsChatOpen] = useState(true);

  return (
    <div data-testid="zavorth-ide-workspace" className="flex h-full w-full min-h-0 overflow-hidden bg-zv-canvas">
      {/* Left/Center IDE Surface: Files + ZavorthCodeEditor + Collapsible Bottom PTY Terminal */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Compact IDE Top Strip */}
        <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-zv-line/70 bg-zv-raised/55 px-2.5">
          <div className="inline-flex items-center gap-0.5 rounded-md bg-zv-sunken/80 p-0.5 text-[11px]">
            <button
              type="button"
              data-testid="ide-tab-files"
              onClick={() => setLeftSection('files')}
              className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                leftSection === 'files'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              Explorer &amp; Editor
            </button>
            <button
              type="button"
              data-testid="ide-tab-git"
              onClick={() => setLeftSection('git')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                leftSection === 'git'
                  ? 'bg-zv-canvas text-zv-primary shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconGitBranch size={11.5} />
              <span>Git Changes</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="ide-toggle-terminal"
              onClick={() => setIsTerminalOpen((v) => !v)}
              className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] transition-colors cursor-pointer ${
                isTerminalOpen
                  ? 'bg-zv-accent/15 text-zv-accent'
                  : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
              }`}
              title="Toggle Integrated Terminal"
            >
              <IconTerminal2 size={12.5} />
              <span>Terminal</span>
            </button>
            <button
              type="button"
              data-testid="ide-toggle-chat"
              onClick={() => setIsChatOpen((v) => !v)}
              className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] transition-colors cursor-pointer ${
                isChatOpen
                  ? 'bg-zv-accent/15 text-zv-accent'
                  : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
              }`}
              title="Toggle Zavorth Agent Chat"
            >
              <IconMessageCircle size={12.5} />
              <span>Agent Chat</span>
            </button>
            <button
              type="button"
              data-testid="ide-exit-btn"
              onClick={onExitIdeMode}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-zv-line px-2 text-[10.5px] text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
              title="Return to Chat Mode"
            >
              <IconLayoutBottombar size={12} />
              <span>Chat Mode</span>
            </button>
          </div>
        </div>

        {/* Main Editor / Git Pane */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {leftSection === 'files' ? <FilesPane /> : <ChangesPane />}
        </div>

        {/* Collapsible Integrated PTY Terminal */}
        {isTerminalOpen && (
          <div
            data-testid="ide-terminal-drawer"
            className="h-[210px] shrink-0 overflow-hidden border-t border-zv-line bg-zv-canvas"
          >
            <TerminalPane />
          </div>
        )}
      </div>

      {/* Right Coupled Zavorth Agent Chat Sidebar (100% live Gateway + Agents + Vault + MCP) */}
      {isChatOpen && (
        <div
          data-testid="ide-coupled-chat-sidebar"
          className="flex w-[420px] shrink-0 flex-col overflow-hidden border-l border-zv-line bg-zv-canvas"
        >
          {chatSidebar}
        </div>
      )}
    </div>
  );
};
