import React, { useState, useRef, useEffect } from 'react';
import {
  IconArrowUp,
  IconChevronDown,
  IconMicrophone,
  IconDeviceDesktop,
  IconFolder,
  IconPlayerStop,
} from '@tabler/icons-react';
import { addMessageToActiveSession } from '@/core/session/SessionBus';
import { EnvironmentPopover } from './EnvironmentPopover';

export interface ComposerProps {
  readonly isRunning?: boolean;
  readonly onStop?: () => void;
}

export const TwoLineComposer: React.FC<ComposerProps> = ({ isRunning = false, onStop }) => {
  const [prompt, setPrompt] = useState('');
  const [environment, setEnvironment] = useState('This computer');
  const [folder, setFolder] = useState('zavorth-workspace');
  const [model, setModel] = useState('Opus 3.5  Medium  Auto');
  const [isEnvOpen, setIsEnvOpen] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState(false);
  const envRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (envRef.current && !envRef.current.contains(e.target as Node)) {
        setIsEnvOpen(false);
      }
    };
    if (isEnvOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isEnvOpen]);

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
    setIsEnvOpen(false);

    // Simulate Agent response matching Claude Desktop flow
    setTimeout(() => {
      addMessageToActiveSession({
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        content: `Executed task: "${trimmed}". Clean-room sovereign architecture updated with complete visual harmony.`,
        timestamp: Date.now(),
      });
    }, 700);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // Context progress circle (12% like in screenshot 7)
  const contextUsedPercent = 12;
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - contextUsedPercent / 100);

  return (
    <div className="relative px-6 pb-4 pt-1 shrink-0 bg-[#161519] select-none">
      <div className="max-w-[768px] mx-auto flex flex-col gap-2">
        {/* Environment Popover (Screenshot 6 Exact) */}
        {isEnvOpen && (
          <div ref={envRef}>
            <EnvironmentPopover
              currentEnv={environment}
              onSelectEnv={(env) => setEnvironment(env)}
              onClose={() => setIsEnvOpen(false)}
            />
          </div>
        )}

        {/* Floating Capsule (Claude Desktop Exact) */}
        <div className="bg-[#1e1d23] border border-[#2e2d38] focus-within:border-[#3e3c4a] rounded-2xl p-3 shadow-2xl transition-all flex flex-col gap-2">
          {/* Upper Textarea */}
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="+ Describe a task or ask a question"
            rows={2}
            className="w-full bg-transparent border-0 outline-none resize-none text-[13.5px] leading-[20px] text-[#f0edf5] placeholder-[#787584] font-normal"
          />

          {/* Bottom Actions Row (Claude Desktop Exact) */}
          <div className="flex items-center justify-between pt-0.5">
            {/* Left Controls: Environment + Folder Pills */}
            <div className="flex items-center gap-1.5">
              {/* Environment Pill */}
              <button
                onClick={() => setIsEnvOpen(!isEnvOpen)}
                className="flex items-center gap-1.5 text-[12px] font-medium text-[#a09da8] hover:text-[#f0edf5] px-2.5 py-1 rounded-lg hover:bg-[#282732] border border-transparent hover:border-[#302f3a] transition-all"
              >
                <IconDeviceDesktop size={13} className="text-[#8c8998]" />
                <span>{environment}</span>
                <IconChevronDown size={11} className="text-[#6e6b78]" />
              </button>

              {/* Folder Pill */}
              <button
                onClick={() => {
                  const folders = ['zavorth-workspace', 'quantbrasil', 'programeai'];
                  const next = folders[(folders.indexOf(folder) + 1) % folders.length];
                  setFolder(next);
                }}
                className="flex items-center gap-1.5 text-[12px] font-medium text-[#a09da8] hover:text-[#f0edf5] px-2.5 py-1 rounded-lg hover:bg-[#282732] border border-transparent hover:border-[#302f3a] transition-all"
              >
                <IconFolder size={13} className="text-[#8c8998]" />
                <span>{folder}</span>
                <IconChevronDown size={11} className="text-[#6e6b78]" />
              </button>
            </div>

            {/* Right Controls: Model Picker + Microphone + Send/Stop */}
            <div className="flex items-center gap-2">
              {/* Model Badge */}
              <button
                onClick={() => {
                  const models = [
                    'Opus 3.5  Medium  Auto',
                    'Claude 3.7 Sonnet  High  Auto',
                    'Claude 3.5 Haiku  Fast',
                  ];
                  const next = models[(models.indexOf(model) + 1) % models.length];
                  setModel(next);
                }}
                className="flex items-center gap-1.5 text-[12px] font-medium text-[#a09da8] hover:text-[#f0edf5] px-2.5 py-1 rounded-lg hover:bg-[#282732] transition-colors"
              >
                <span>{model}</span>
                <IconChevronDown size={11} className="text-[#6e6b78]" />
              </button>

              {/* Microphone Button */}
              <button
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#8c8998] hover:text-[#f0edf5] hover:bg-[#282732] transition-colors"
                title="Voice dictation"
              >
                <IconMicrophone size={15} />
              </button>

              {/* Send or Stop Button */}
              {isRunning ? (
                <button
                  onClick={onStop}
                  className="w-7 h-7 rounded-full bg-[#f0edf5] text-[#141316] hover:bg-white flex items-center justify-center shadow-md transition-all"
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
                      ? 'bg-[#f0edf5] text-[#141316] hover:bg-white shadow-md'
                      : 'bg-[#282732] text-[#6e6b78] cursor-not-allowed'
                  }`}
                  title="Send message (Enter)"
                >
                  <IconArrowUp size={15} className="stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Legend + Context Meter (Claude Desktop & Harness Exact) */}
        <div className="flex items-center justify-between text-[11px] text-[#6e6b78] select-none px-2 pt-0.5">
          <div className="flex items-center gap-3">
            <span>⏎ to send</span>
            <span>·</span>
            <span>⇧⏎ to newline</span>
            <span>·</span>
            <span>⌘⏎ to queue for later</span>
          </div>

          <div className="flex items-center gap-1.5 text-[#8c8998]">
            {/* Clean SVG Radial Progress Ring */}
            <svg className="w-3.5 h-3.5 -rotate-90 shrink-0" viewBox="0 0 16 16">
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
                stroke="#a09da8"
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
