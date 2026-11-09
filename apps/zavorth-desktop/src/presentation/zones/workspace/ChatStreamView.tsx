import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCopy,
  IconShare,
  IconChevronDown,
  IconChevronRight,
  IconTerminal2,
  IconPlus,
  IconWorld,
  IconFolder,
  IconDots,
  IconArrowsMaximize,
  IconCheck,
  IconLayoutColumns,
  IconBrandVscode,
} from '@tabler/icons-react';
import { sessionsStore, activeSessionIdStore } from '@/core/session/SessionBus';
import { NewSessionCard } from './NewSessionCard';

export interface ChatStreamViewProps {
  readonly onToggleBrowser?: () => void;
  readonly isBrowserOpen?: boolean;
}

export const ChatStreamView: React.FC<ChatStreamViewProps> = ({
  onToggleBrowser,
  isBrowserOpen,
}) => {
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const [activeTab, setActiveTab] = useState<'chat' | 'trajectory'>('chat');
  const [isTimingOpen, setIsTimingOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const messages = activeSession?.messages ?? [];

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-[#16171a] overflow-hidden select-none">
      {/* Conversation Header (Reaches top of window, with traffic light / drag space) */}
      <header className="px-5 pt-3 pb-0 border-b border-[#22242a] flex flex-col gap-2 shrink-0 bg-[#16171a] drag-region">
        <div className="flex items-center justify-between no-drag">
          {/* Title */}
          <div className="flex items-center gap-3">
            <h2 className="text-[13.5px] font-semibold text-[#ededef] truncate max-w-[340px]">
              {activeSession?.title ?? 'Workspace'}
            </h2>
          </div>

          {/* Action Icons Group (Harness Studio Exact) */}
          <div className="flex items-center gap-0.5 text-[#80828e] bg-[#1a1b20] border border-[#262830] rounded-lg p-0.5">
            <button
              className="p-1.5 rounded hover:text-[#ededef] hover:bg-[#252730] transition-colors"
              title="Split View"
            >
              <IconLayoutColumns size={14} />
            </button>
            <button
              className="p-1.5 rounded hover:text-[#ededef] hover:bg-[#252730] transition-colors"
              title="Terminal"
            >
              <IconTerminal2 size={14} />
            </button>
            <button
              className="p-1.5 rounded hover:text-[#ededef] hover:bg-[#252730] transition-colors"
              title="Add Pane"
            >
              <IconPlus size={14} />
            </button>
            <button
              onClick={onToggleBrowser}
              className={`p-1.5 rounded hover:text-[#ededef] hover:bg-[#252730] transition-colors ${
                isBrowserOpen ? 'text-[#ededef] bg-[#252730]' : ''
              }`}
              title="Toggle DevPreview Browser"
            >
              <IconWorld size={14} />
            </button>
            <button
              className="p-1.5 rounded hover:text-[#ededef] hover:bg-[#252730] transition-colors"
              title="Files"
            >
              <IconFolder size={14} />
            </button>
            <button
              className="p-1.5 rounded hover:text-[#ededef] hover:bg-[#252730] transition-colors"
              title="Editor"
            >
              <IconBrandVscode size={14} />
            </button>
            <button
              className="p-1.5 rounded hover:text-[#ededef] hover:bg-[#252730] transition-colors"
              title="More"
            >
              <IconDots size={14} />
            </button>
          </div>
        </div>

        {/* Chat / Trajectory Tabs */}
        <div className="flex items-center gap-5 text-[12.5px] font-medium pt-1 no-drag">
          <button
            onClick={() => setActiveTab('chat')}
            className={`pb-2 relative transition-colors ${
              activeTab === 'chat' ? 'text-[#ededef]' : 'text-[#676974] hover:text-[#a0a2af]'
            }`}
          >
            <span>Chat</span>
            {activeTab === 'chat' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#ededef] rounded-full" />
            )}
          </button>
          <button
            onClick={() => setActiveTab('trajectory')}
            className={`pb-2 relative transition-colors ${
              activeTab === 'trajectory' ? 'text-[#ededef]' : 'text-[#676974] hover:text-[#a0a2af]'
            }`}
          >
            <span>Trajectory</span>
            {activeTab === 'trajectory' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#ededef] rounded-full" />
            )}
          </button>
        </div>
      </header>

      {/* Message Stream Column */}
      <div className="flex-1 overflow-y-auto px-6 py-6 chat-scroll-mask">
        <div className="max-w-[768px] mx-auto flex flex-col gap-6">
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex flex-col items-end gap-1.5 ml-auto max-w-[85%]">
                  {/* User Bubble */}
                  <div className="bg-[#202228] border border-[#2a2c34] rounded-2xl px-4 py-2.5 text-[13.5px] leading-[20px] text-[#ededef] select-text shadow-sm">
                    {msg.content}
                  </div>

                  {/* Time & Action Row */}
                  <div className="flex items-center gap-2 text-[11px] text-[#676974] pr-1">
                    <span>
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <button
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="p-1 hover:text-[#ededef] rounded transition-colors"
                      title="Copy message"
                    >
                      {copiedId === msg.id ? (
                        <IconCheck size={12} className="text-[#10b981]" />
                      ) : (
                        <IconCopy size={12} />
                      )}
                    </button>
                  </div>
                </div>
              );
            }

            // Assistant Response (Inline, Calm, High-Density)
            return (
              <div key={msg.id} className="flex flex-col gap-3 mr-auto w-full select-text">
                {/* Completed Timing Badge */}
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setIsTimingOpen(!isTimingOpen)}
                    className="flex items-center gap-1 text-[11.5px] font-medium text-[#80828f] hover:text-[#b0b2bf] transition-colors py-0.5"
                  >
                    <span>Completed in 37s</span>
                    {isTimingOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
                  </button>
                </div>

                {/* Collapsible Steps / Thought Breakdown */}
                {isTimingOpen && msg.thoughts && (
                  <div className="p-3 bg-[#1a1b20] border border-[#262830] rounded-xl text-[12px] text-[#9da0ac] font-mono leading-relaxed select-text">
                    {msg.thoughts}
                  </div>
                )}

                {/* Assistant Message Body */}
                <div className="text-[13.5px] leading-[22px] text-[#d0d2db] flex flex-col gap-3 font-normal">
                  <p>
                    Yes — the sovereign clean-room desktop architecture is active and running. The legacy
                    codebase has been safely preserved in <code className="text-[#d0d2db] px-1.5 py-0.5 rounded bg-[#202228] border border-[#2b2d36] font-mono text-[11.5px]">apps/zavorth-desktop-legacy</code>.
                  </p>

                  <div className="flex flex-col gap-1.5 pl-1">
                    <div>
                      <strong className="text-[#ededef] font-semibold">Zero ghost debt:</strong> Eliminated the 16,000-line monolithic main file and identical upstream path structures.
                    </div>
                    <div>
                      <strong className="text-[#ededef] font-semibold">Clean-room shell:</strong> Ultra-lean 84-line Electron runner with context isolation and typed IPC channels.
                    </div>
                    <div>
                      <strong className="text-[#ededef] font-semibold">Harness Studio parity:</strong> Direct alignment with the multi-pane split workspace, DevPreview browser, and floating 2-line composer.
                    </div>
                  </div>

                  {/* Subagent Task Proposal Card (Harness Studio Exact) */}
                  <NewSessionCard
                    title="Parallel Test Runner & Coverage Analysis"
                    brief="Spin up isolated git worktree wt-test-suite on branch feat/coverage-check to execute unit and e2e suites without modifying active staging directory."
                    worktreeInfo="test-runner · new worktree · branch feat/coverage-check"
                  />
                  <div className="bg-[#18191e] border border-[#262830] rounded-xl overflow-hidden my-1 shadow-sm">
                    <div className="h-8 px-3 bg-[#1d1f25] border-b border-[#262830] flex items-center justify-between text-[11px] text-[#717380] select-none">
                      <span className="font-mono text-[#9da0ac]">js</span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleCopy(`${msg.id}-code`, '// sovereign')}
                          className="hover:text-[#ededef] transition-colors"
                          title="Copy Code"
                        >
                          <IconCopy size={12} />
                        </button>
                        <button className="hover:text-[#ededef] transition-colors" title="Expand">
                          <IconArrowsMaximize size={12} />
                        </button>
                      </div>
                    </div>
                    <pre className="p-3 text-[12.5px] font-mono leading-[20px] overflow-x-auto bg-[#18191e]">
                      <code>
                        <span className="text-[#93c5fd]">document</span>.<span className="text-[#67e8f9]">getElementById</span>(<span className="text-[#86efac]">'signup'</span>).<span className="text-[#67e8f9]">addEventListener</span>(<span className="text-[#86efac]">'submit'</span>, (<span className="text-[#fdba74]">e</span>) =&gt; &#123;{'\n'}
                        {'  '}<span className="text-[#fdba74]">e</span>.<span className="text-[#67e8f9]">preventDefault</span>();{'\n'}
                        {'  '}<span className="text-[#c084fc]">const</span> <span className="text-[#ededef]">name</span> = <span className="text-[#fdba74]">e</span>.<span className="text-[#93c5fd]">target</span>.<span className="text-[#93c5fd]">elements</span>.<span className="text-[#ededef]">name</span>.<span className="text-[#93c5fd]">value</span>.<span className="text-[#67e8f9]">trim</span>();{'\n'}
                        {'  '}<span className="text-[#c084fc]">if</span> (!<span className="text-[#ededef]">name</span>) <span className="text-[#c084fc]">return</span>;{'\n'}
                        {'  '}<span className="text-[#c084fc]">const</span> <span className="text-[#ededef]">thanks</span> = <span className="text-[#93c5fd]">document</span>.<span className="text-[#67e8f9]">getElementById</span>(<span className="text-[#86efac]">'thanks'</span>);{'\n'}
                        {'  '}<span className="text-[#ededef]">thanks</span>.<span className="text-[#93c5fd]">textContent</span> = <span className="text-[#86efac]">'Thanks, '</span> + <span className="text-[#ededef]">name</span> + <span className="text-[#86efac]">'! Check your inbox.'</span>;{'\n'}
                        &#125;);
                      </code>
                    </pre>
                  </div>
                </div>

                {/* Assistant Footer Action Row */}
                <div className="flex items-center gap-3 text-[11px] text-[#676974] pt-1 select-none">
                  <button
                    onClick={() => handleCopy(msg.id, msg.content)}
                    className="p-1 hover:text-[#ededef] rounded transition-colors"
                    title="Copy response"
                  >
                    <IconCopy size={12} />
                  </button>
                  <button className="p-1 hover:text-[#ededef] rounded transition-colors" title="Share">
                    <IconShare size={12} />
                  </button>
                  <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1c1d22] border border-[#272930] text-[#80828e]">
                    <span>Usage 454K tok</span>
                  </div>
                  <span>14:47</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
