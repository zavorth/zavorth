import React, { useState, useRef, useEffect } from 'react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconMicrophone,
  IconDeviceDesktop,
  IconFolder,
  IconShieldCheck,
  IconPlayerStop,
} from '@tabler/icons-react';
import { addMessageToActiveSession } from '@/core/session/SessionBus';
import { EnvironmentPopover } from './EnvironmentPopover';
import { CommandMenuPopover } from './CommandMenuPopover';
import { ModelSelectorPopover, AVAILABLE_MODELS, ModelOption } from './ModelSelectorPopover';

export interface ComposerProps {
  readonly isRunning?: boolean;
  readonly onStop?: () => void;
  readonly initialPrompt?: string;
}

export const TwoLineComposer: React.FC<ComposerProps> = ({
  isRunning = false,
  onStop,
  initialPrompt = '',
}) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [environment, setEnvironment] = useState('This computer');
  const [folder, setFolder] = useState('zavorth-workspace');
  const [permissionMode, setPermissionMode] = useState('Standard');
  const [selectedModel, setSelectedModel] = useState<ModelOption>(AVAILABLE_MODELS[0]);

  // Popover toggle states
  const [isCommandMenuOpen, setIsCommandMenuOpen] = useState(false);
  const [isEnvOpen, setIsEnvOpen] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState(false);

  const commandRef = useRef<HTMLDivElement>(null);
  const envRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (commandRef.current && !commandRef.current.contains(target)) {
        setIsCommandMenuOpen(false);
      }
      if (envRef.current && !envRef.current.contains(target)) {
        setIsEnvOpen(false);
      }
      if (modelRef.current && !modelRef.current.contains(target)) {
        setIsModelOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
    setIsCommandMenuOpen(false);
    setIsEnvOpen(false);
    setIsModelOpen(false);

    // Simulate Agent execution matching Claude Desktop flow
    setTimeout(() => {
      addMessageToActiveSession({
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        content: `Executed task: "${trimmed}". Environment pre-conditions and worktrees verified with zero regression.`,
        timestamp: Date.now(),
      });
    }, 700);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === '/' && prompt === '') {
      setIsCommandMenuOpen(true);
    }
  };

  const handleSelectCommand = (cmd: string) => {
    setIsCommandMenuOpen(false);
    if (cmd.startsWith('/')) {
      setPrompt(`${cmd} `);
    } else if (cmd === 'file') {
      setPrompt((p) => `${p}@`);
    }
  };

  // Radial context gauge (12% like in screenshot 7)
  const contextUsedPercent = 12;
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - contextUsedPercent / 100);

  return (
    <div className="relative px-6 pb-4 pt-1 shrink-0 bg-[#161519] select-none">
      <div className="max-w-[768px] mx-auto flex flex-col gap-2 relative">
        {/* Command Menu Popover (+ Button Popover from Image 1) */}
        {isCommandMenuOpen && (
          <div ref={commandRef}>
            <CommandMenuPopover
              onSelectCommand={handleSelectCommand}
              onClose={() => setIsCommandMenuOpen(false)}
            />
          </div>
        )}

        {/* Environment Popover (Image 2 Parity) */}
        {isEnvOpen && (
          <div ref={envRef}>
            <EnvironmentPopover
              currentEnv={environment}
              onSelectEnv={(env) => setEnvironment(env)}
              onClose={() => setIsEnvOpen(false)}
            />
          </div>
        )}

        {/* Model Selector Popover */}
        {isModelOpen && (
          <div ref={modelRef}>
            <ModelSelectorPopover
              currentModelId={selectedModel.id}
              onSelectModel={(m) => setSelectedModel(m)}
              onClose={() => setIsModelOpen(false)}
            />
          </div>
        )}

        {/* Floating Composer Capsule (Harness Studio & Claude Desktop Parity) */}
        <div className="bg-[#1c1b22] border border-[#2b2a36] focus-within:border-[#3d3b4a] rounded-2xl p-3 shadow-2xl transition-all flex flex-col gap-2.5">
          {/* Upper Textarea */}
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message or run a task, / commands, @ files or sessions..."
            rows={2}
            className="w-full bg-transparent border-0 outline-none resize-none text-[13px] leading-[20px] text-[#ededef] placeholder-[#6c6978] font-normal"
          />

          {/* Bottom Controls Row: Perfectly Aligned */}
          <div className="flex items-center justify-between pt-0.5">
            {/* Left Controls: Plus + Environment + Folder + Permission */}
            <div className="flex items-center gap-1.5">
              {/* Plus Button (Image 1 Parity) */}
              <button
                onClick={() => {
                  setIsCommandMenuOpen(!isCommandMenuOpen);
                  setIsEnvOpen(false);
                  setIsModelOpen(false);
                }}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors border ${
                  isCommandMenuOpen
                    ? 'bg-[#282734] border-[#3d3c4e] text-[#ededef]'
                    : 'bg-[#201f28] border-[#2a2934] text-[#8e8b9a] hover:text-[#ededef] hover:bg-[#282734]'
                }`}
                title="Add file, goal, plan, or commands"
              >
                <IconPlus size={15} />
              </button>

              {/* Environment Pill */}
              <button
                onClick={() => {
                  setIsEnvOpen(!isEnvOpen);
                  setIsCommandMenuOpen(false);
                  setIsModelOpen(false);
                }}
                className="flex items-center gap-1 text-[11.5px] font-medium text-[#8e8b9a] hover:text-[#ededef] px-2 py-1 rounded-lg hover:bg-[#22212a] border border-transparent hover:border-[#2b2a36] transition-all"
              >
                <IconDeviceDesktop size={13} className="text-[#6c6978]" />
                <span>{environment}</span>
                <IconChevronDown size={11} className="text-[#555260]" />
              </button>

              {/* Folder / Workspace Pill */}
              <button
                onClick={() => {
                  const folders = ['zavorth-workspace', 'quantbrasil', 'programeai'];
                  const next = folders[(folders.indexOf(folder) + 1) % folders.length];
                  setFolder(next);
                }}
                className="flex items-center gap-1 text-[11.5px] font-medium text-[#8e8b9a] hover:text-[#ededef] px-2 py-1 rounded-lg hover:bg-[#22212a] border border-transparent hover:border-[#2b2a36] transition-all"
              >
                <IconFolder size={13} className="text-[#6c6978]" />
                <span>{folder}</span>
                <IconChevronDown size={11} className="text-[#555260]" />
              </button>

              {/* Permission Mode Pill */}
              <button
                onClick={() => {
                  const modes = ['Standard', 'Full Access', 'Read Only'];
                  const next = modes[(modes.indexOf(permissionMode) + 1) % modes.length];
                  setPermissionMode(next);
                }}
                className="flex items-center gap-1 text-[11.5px] font-medium text-[#6c6978] hover:text-[#8e8b9a] px-2 py-1 rounded-lg hover:bg-[#22212a] transition-all"
                title="Permission Preset"
              >
                <IconShieldCheck size={13} />
                <span>{permissionMode}</span>
              </button>
            </div>

            {/* Right Controls: Model Selector + Token Circle Gauge + Dictation + Send Button */}
            <div className="flex items-center gap-2">
              {/* Model Badge (Clicks to open ModelSelectorPopover) */}
              <button
                onClick={() => {
                  setIsModelOpen(!isModelOpen);
                  setIsCommandMenuOpen(false);
                  setIsEnvOpen(false);
                }}
                className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#8e8b9a] hover:text-[#ededef] px-2 py-1 rounded-lg hover:bg-[#22212a] transition-colors"
              >
                <span>{selectedModel.name}</span>
                <span className="text-[10px] text-[#6c6978] font-mono">{selectedModel.variant}</span>
                <IconChevronDown size={11} className="text-[#555260]" />
              </button>

              {/* Radial Context Token Ring */}
              <div
                className="flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-mono text-[#6c6978]"
                title="Session context token consumption"
              >
                <svg className="w-3 h-3 -rotate-90 shrink-0" viewBox="0 0 16 16">
                  <circle
                    cx="8"
                    cy="8"
                    r={radius}
                    fill="none"
                    stroke="#2a2933"
                    strokeWidth="2"
                  />
                  <circle
                    cx="8"
                    cy="8"
                    r={radius}
                    fill="none"
                    stroke="#8e8b9a"
                    strokeWidth="1.8"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeOffset}
                    strokeLinecap="round"
                  />
                </svg>
                <span>{contextUsedPercent}%</span>
              </div>

              {/* Microphone Voice Button */}
              <button
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#6c6978] hover:text-[#ededef] hover:bg-[#22212a] transition-colors"
                title="Voice dictation"
              >
                <IconMicrophone size={14} />
              </button>

              {/* Send or Stop Button */}
              {isRunning ? (
                <button
                  onClick={onStop}
                  className="w-7 h-7 rounded-full bg-[#ededef] text-[#141316] hover:bg-white flex items-center justify-center shadow-md transition-all"
                  title="Stop agent run"
                >
                  <IconPlayerStop size={12} className="fill-[#141316]" />
                </button>
              ) : (
                <button
                  disabled={!prompt.trim()}
                  onClick={handleSend}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-all ${
                    prompt.trim()
                      ? 'bg-[#ededef] text-[#141316] hover:bg-white shadow-md cursor-pointer'
                      : 'bg-[#24232c] text-[#555260] cursor-not-allowed'
                  }`}
                  title="Send message (Enter)"
                >
                  <IconArrowUp size={14} className="stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
