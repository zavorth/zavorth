import React, { useState, useRef, useEffect } from 'react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconMicrophone,
  IconDeviceDesktop,
  IconFolder,
  IconEdit,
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
  const [mode, setMode] = useState('Workspace Write');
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

    // Simulate Agent execution
    setTimeout(() => {
      addMessageToActiveSession({
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        content: `Executed: "${trimmed}". Environment pre-conditions and worktrees verified with zero side-effects.`,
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
    <div className="relative px-6 pb-3 pt-1 shrink-0 bg-[#161519] select-none">
      <div className="max-w-[700px] mx-auto flex flex-col gap-1.5 relative">
        {/* Command Menu Popover (+ Button Popover from Image 1) */}
        {isCommandMenuOpen && (
          <div ref={commandRef}>
            <CommandMenuPopover
              onSelectCommand={handleSelectCommand}
              onClose={() => setIsCommandMenuOpen(false)}
            />
          </div>
        )}

        {/* Environment Popover */}
        {isEnvOpen && (
          <div ref={envRef} className="absolute bottom-10 left-0 z-50">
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

        {/* Slim Floating Composer Card */}
        <div className="bg-[#1b1a21] border border-[#282734] focus-within:border-[#383648] rounded-2xl p-2.5 shadow-xl transition-all flex flex-col gap-1.5">
          {/* Upper Textarea */}
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe a task or ask a question, / commands, @ files..."
            rows={2}
            className="w-full bg-transparent border-0 outline-none resize-none text-[13px] leading-[19px] text-[#ededef] placeholder-[#646272] font-normal"
          />

          {/* Bottom Controls Inside Composer */}
          <div className="flex items-center justify-between pt-0.5">
            {/* Left Controls: Plus Button & Access Mode */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  setIsCommandMenuOpen(!isCommandMenuOpen);
                  setIsEnvOpen(false);
                  setIsModelOpen(false);
                }}
                className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                  isCommandMenuOpen
                    ? 'bg-[#262531] text-[#ededef]'
                    : 'text-[#827f90] hover:text-[#ededef] hover:bg-[#23222d]'
                }`}
                title="Add file, commands, or tools"
              >
                <IconPlus size={14} />
              </button>

              <button
                onClick={() => {
                  const modes = ['Workspace Write', 'Workspace Read', 'Full Access'];
                  const next = modes[(modes.indexOf(mode) + 1) % modes.length];
                  setMode(next);
                }}
                className="flex items-center gap-1 text-[11.5px] font-medium text-[#827f90] hover:text-[#ededef] px-2 py-0.5 rounded-md hover:bg-[#23222d] transition-colors"
              >
                <IconEdit size={12} className="text-[#646272]" />
                <span>{mode}</span>
                <IconChevronDown size={10} className="text-[#555260]" />
              </button>
            </div>

            {/* Right Controls: Dictation + Send Button */}
            <div className="flex items-center gap-1.5">
              {/* Dictation */}
              <button
                className="w-6 h-6 rounded-full flex items-center justify-center text-[#646272] hover:text-[#ededef] hover:bg-[#23222d] transition-colors"
                title="Voice dictation"
              >
                <IconMicrophone size={13} />
              </button>

              {/* Send or Stop Button */}
              {isRunning ? (
                <button
                  onClick={onStop}
                  className="w-6 h-6 rounded-full bg-[#ededef] text-[#141316] hover:bg-white flex items-center justify-center shadow-md transition-all"
                  title="Stop agent run"
                >
                  <IconPlayerStop size={11} className="fill-[#141316]" />
                </button>
              ) : (
                <button
                  disabled={!prompt.trim()}
                  onClick={handleSend}
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                    prompt.trim()
                      ? 'bg-[#ededef] text-[#141316] hover:bg-white shadow-md cursor-pointer'
                      : 'bg-[#222129] text-[#4d4a58] cursor-not-allowed'
                  }`}
                  title="Send message (Enter)"
                >
                  <IconArrowUp size={13} className="stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Sub-bar Below Composer: Environment + Folder on Left, Model Selector + Token Gauge on Right */}
        <div className="flex items-center justify-between text-[11px] text-[#6c6978] select-none px-1">
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                setIsEnvOpen(!isEnvOpen);
                setIsCommandMenuOpen(false);
                setIsModelOpen(false);
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-[#201f28] hover:text-[#dedbe8] transition-colors"
            >
              <IconDeviceDesktop size={12} className="text-[#555260]" />
              <span>{environment}</span>
              <IconChevronDown size={10} className="text-[#555260]" />
            </button>

            <button
              onClick={() => {
                const folders = ['zavorth-workspace', 'quantbrasil', 'programeai'];
                const next = folders[(folders.indexOf(folder) + 1) % folders.length];
                setFolder(next);
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-[#201f28] hover:text-[#dedbe8] transition-colors"
            >
              <IconFolder size={12} className="text-[#555260]" />
              <span>{folder}</span>
              <IconChevronDown size={10} className="text-[#555260]" />
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Model Badge */}
            <button
              onClick={() => {
                setIsModelOpen(!isModelOpen);
                setIsCommandMenuOpen(false);
                setIsEnvOpen(false);
              }}
              className="flex items-center gap-1 text-[11px] font-medium text-[#7e7a8e] hover:text-[#ededef] px-2 py-0.5 rounded-md hover:bg-[#201f28] transition-colors"
            >
              <span>{selectedModel.name}</span>
              <span className="text-[9.5px] text-[#555260] font-mono">{selectedModel.variant}</span>
              <IconChevronDown size={10} className="text-[#555260]" />
            </button>

            {/* Radial Context Token Gauge */}
            <div
              className="flex items-center gap-1 text-[#726f80] font-mono text-[10.5px]"
              title="Session context token consumption"
            >
            <svg className="w-3 h-3 -rotate-90 shrink-0" viewBox="0 0 16 16">
              <circle
                cx="8"
                cy="8"
                r={radius}
                fill="none"
                stroke="#24232c"
                strokeWidth="2"
              />
              <circle
                cx="8"
                cy="8"
                r={radius}
                fill="none"
                stroke="#7e7a8e"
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
    </div>
  );
};
