import React, { useState, useRef, useEffect } from 'react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconEdit,
  IconPaperclip,
  IconTarget,
  IconFileText,
  IconClock,
  IconShieldCheck,
  IconDatabase,
  IconDownload,
  IconCrosshair,
  IconPlug,
  IconPlayerStop,
} from '@tabler/icons-react';
import { addMessageToActiveSession } from '@/core/session/SessionBus';

export interface ComposerProps {
  readonly isRunning?: boolean;
  readonly onStop?: () => void;
}

export const TwoLineComposer: React.FC<ComposerProps> = ({ isRunning = false, onStop }) => {
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState('Workspace Write');
  const [model, setModel] = useState('Claude 3.7 Sonnet High');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  const handleSend = () => {
    const trimmed = prompt.trim();
    if (!trimmed) return;

    addMessageToActiveSession({
      id: `msg-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    });

    setPrompt('');
    setIsMenuOpen(false);

    // Simulate Agent response
    setTimeout(() => {
      addMessageToActiveSession({
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        content: `Executed: "${trimmed}". Environment pre-conditions and worktrees verified with zero side-effects.`,
        timestamp: Date.now(),
        thoughts: 'Step 1: Check worktree status.\nStep 2: Execute surgical operation.\nStep 3: Persist progress checkpoint.',
      });
    }, 700);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === '/' && prompt === '') {
      setIsMenuOpen(true);
    }
  };

  const handleSelectMenuItem = (action: string) => {
    setIsMenuOpen(false);
    if (action.startsWith('/')) {
      setPrompt(`${action} `);
    }
  };

  // Circular gauge calculations (5% context used)
  const contextUsedPercent = 5;
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - contextUsedPercent / 100);

  return (
    <div className="relative px-6 pb-3 pt-1 shrink-0 bg-[#16171a] select-none">
      <div className="max-w-[768px] mx-auto flex flex-col gap-2">
        {/* Floating Harness Studio + Menu Popover */}
        {isMenuOpen && (
          <div
            ref={menuRef}
            className="absolute bottom-full left-6 mb-2 w-[340px] bg-[#1c1d22] border border-[#2a2c34] rounded-2xl shadow-2xl p-2 z-40 flex flex-col gap-1 text-[12.5px] text-[#ededef]"
          >
            {/* Add Section */}
            <div className="px-2 pt-1 pb-0.5 text-[10.5px] font-semibold text-[#676974] uppercase tracking-wider">
              Add
            </div>

            <button
              onClick={() => handleSelectMenuItem('file')}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <IconPaperclip size={14} className="text-[#80828e]" />
              <span className="font-medium">File</span>
            </button>

            <button
              onClick={() => handleSelectMenuItem('/goal')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <IconTarget size={14} className="text-[#80828e]" />
                <span className="font-medium">Goal</span>
              </div>
              <span className="text-[11px] text-[#676974] truncate max-w-[190px]">
                Set or view the goal for a task
              </span>
            </button>

            <button
              onClick={() => handleSelectMenuItem('/plan')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <IconFileText size={14} className="text-[#80828e]" />
                <span className="font-medium">Plan</span>
              </div>
              <span className="text-[11px] text-[#676974] truncate max-w-[190px]">
                Enter or leave plan mode
              </span>
            </button>

            {/* Commands Section */}
            <div className="px-2 pt-2 pb-0.5 text-[10.5px] font-semibold text-[#676974] uppercase tracking-wider border-t border-[#252731] mt-1">
              Commands
            </div>

            <button
              onClick={() => handleSelectMenuItem('/compact')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <IconClock size={14} className="text-[#80828e]" />
                <span className="font-medium">Compact</span>
              </div>
              <span className="text-[11px] text-[#676974] truncate max-w-[190px]">
                Compact conversation history
              </span>
            </button>

            <button
              onClick={() => handleSelectMenuItem('/permission')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <IconShieldCheck size={14} className="text-[#80828e]" />
                <span className="font-medium">Permission</span>
              </div>
              <span className="text-[11px] text-[#676974] truncate max-w-[190px]">
                Switch permission preset
              </span>
            </button>

            <button
              onClick={() => handleSelectMenuItem('/model')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <IconDatabase size={14} className="text-[#80828e]" />
                <span className="font-medium">Model</span>
              </div>
              <span className="text-[11px] text-[#676974] truncate max-w-[190px]">
                Select model for conversation
              </span>
            </button>

            <button
              onClick={() => handleSelectMenuItem('/export')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <IconDownload size={14} className="text-[#80828e]" />
                <span className="font-medium">Export</span>
              </div>
              <span className="text-[11px] text-[#676974] truncate max-w-[190px]">
                Download session log archive
              </span>
            </button>

            <button
              onClick={() => handleSelectMenuItem('/preview-select')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <IconCrosshair size={14} className="text-[#80828e]" />
                <span className="font-medium">preview-select</span>
              </div>
              <span className="text-[11px] text-[#676974] truncate max-w-[190px]">
                Attach picked browser element
              </span>
            </button>

            <button
              onClick={() => handleSelectMenuItem('/connectors')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#252731] transition-colors text-left"
            >
              <div className="flex items-center gap-2.5">
                <IconPlug size={14} className="text-[#80828e]" />
                <span className="font-medium">Connectors</span>
              </div>
              <span className="text-[11px] text-[#676974] truncate max-w-[190px]">
                Manage active MCP tools
              </span>
            </button>
          </div>
        )}

        {/* Composer Rounded Card */}
        <div className="bg-[#1a1b20] border border-[#2b2d36] focus-within:border-[#3e414d] rounded-2xl p-3 shadow-lg shadow-black/20 transition-all flex flex-col gap-2">
          {/* Upper Textarea */}
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message or run a task, / commands, @ files or sessions..."
            rows={2}
            className="w-full bg-transparent border-0 outline-none resize-none text-[13.5px] leading-[20px] text-[#ededef] placeholder-[#676974] font-normal"
          />

          {/* Bottom Actions Row */}
          <div className="flex items-center justify-between pt-1">
            {/* Left Controls: Plus Button & Access Mode Dropdown */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                  isMenuOpen
                    ? 'bg-[#252731] text-[#ededef]'
                    : 'hover:bg-[#252731] text-[#9da0ac] hover:text-[#ededef]'
                }`}
                title="Add file, goal, plan, or command"
              >
                <IconPlus size={16} />
              </button>

              <button
                onClick={() => {
                  const modes = ['Workspace Write', 'Workspace Read', 'Full Access'];
                  const next = modes[(modes.indexOf(mode) + 1) % modes.length];
                  setMode(next);
                }}
                className="flex items-center gap-1.5 text-[12px] font-medium text-[#9da0ac] hover:text-[#ededef] px-2 py-1 rounded-md hover:bg-[#22242c] transition-colors"
              >
                <IconEdit size={13} className="text-[#676974]" />
                <span>{mode}</span>
                <IconChevronDown size={11} className="text-[#676974]" />
              </button>
            </div>

            {/* Right Controls: Model Picker & Send / Stop Button */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const models = [
                    'Claude 3.7 Sonnet High',
                    'DeepSeek-V3 High',
                    'GPT-4o Reasoning',
                    'Ollama Local',
                  ];
                  const next = models[(models.indexOf(model) + 1) % models.length];
                  setModel(next);
                }}
                className="flex items-center gap-1 text-[12px] font-medium text-[#9da0ac] hover:text-[#ededef] px-2 py-1 rounded-md hover:bg-[#22242c] transition-colors"
              >
                <span>{model}</span>
                <IconChevronDown size={11} className="text-[#676974]" />
              </button>

              {isRunning ? (
                <button
                  onClick={onStop}
                  className="w-7 h-7 rounded-full bg-[#ededef] text-[#131416] hover:bg-white flex items-center justify-center shadow-sm transition-all"
                  title="Stop agent run"
                >
                  <IconPlayerStop size={12} className="fill-[#131416]" />
                </button>
              ) : (
                <button
                  disabled={!prompt.trim()}
                  onClick={handleSend}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                    prompt.trim()
                      ? 'bg-[#ededef] text-[#131416] hover:bg-white shadow-sm'
                      : 'bg-[#23252d] text-[#555763] cursor-not-allowed'
                  }`}
                  title="Send message (Enter)"
                >
                  <IconArrowUp size={15} className="stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Telemetry Line with Crisp Circular Radial Gauge (Harness Studio Parity) */}
        <div className="flex items-center justify-center gap-4 text-[11px] text-[#676974] select-none pt-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[#717380]">⏱</span>
            <span>6 turns 17 steps · 209 tok/s</span>
          </div>
          <span>•</span>
          <div className="flex items-center gap-1.5">
            <span className="text-[#717380]">🛢</span>
            <span>555K tok · Cache hit 99%</span>
          </div>
          <span>•</span>
          <div className="flex items-center gap-1.5 text-[#80828f]">
            {/* Clean, Scalable Radial Progress Ring */}
            <svg className="w-3.5 h-3.5 -rotate-90 shrink-0" viewBox="0 0 16 16">
              <circle
                cx="8"
                cy="8"
                r={radius}
                fill="none"
                stroke="#2b2d38"
                strokeWidth="2"
              />
              <circle
                cx="8"
                cy="8"
                r={radius}
                fill="none"
                stroke="#a0a2ae"
                strokeWidth="1.8"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                strokeLinecap="round"
              />
            </svg>
            <span>{contextUsedPercent}% ctx</span>
          </div>
        </div>
      </div>
    </div>
  );
};
