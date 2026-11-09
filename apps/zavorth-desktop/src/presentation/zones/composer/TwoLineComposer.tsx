import React, { useState } from 'react';
import {
  IconPlus,
  IconArrowUp,
  IconChevronDown,
  IconEdit,
  IconPaperclip,
  IconSlash,
  IconAt,
} from '@tabler/icons-react';
import { addMessageToActiveSession } from '@/core/session/SessionBus';
import { SUPPORTED_SLASH_COMMANDS } from '@/core/bridge/HarnessGateway';

export const TwoLineComposer: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState('Workspace Write');
  const [model, setModel] = useState('Claude 3.7 Sonnet');
  const [showSlashMenu, setShowSlashMenu] = useState(false);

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
    setShowSlashMenu(false);

    // Simulate Agent response matching the calm, authoritative tone
    setTimeout(() => {
      addMessageToActiveSession({
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        content: `Executed requested step: "${trimmed}". The sovereign workspace remains aligned with cleanroom principles and verified boundaries.`,
        timestamp: Date.now(),
        thoughts: 'Step 1: Inspect environment pre-conditions.\nStep 2: Apply surgical patch without touching adjacent modules.\nStep 3: Run verify gate test suite.',
      });
    }, 700);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === '/' && prompt === '') {
      setShowSlashMenu(true);
    }
  };

  return (
    <div className="relative px-6 pb-3 pt-1 shrink-0 bg-[#16171a] select-none">
      <div className="max-w-[768px] mx-auto flex flex-col gap-2">
        {/* Floating Slash Palette */}
        {showSlashMenu && (
          <div className="absolute bottom-full mb-2 w-72 bg-[#1a1b20] border border-[#2b2d36] rounded-xl shadow-2xl p-1.5 z-30 flex flex-col gap-0.5 text-[12.5px]">
            <div className="px-2 py-1 text-[10px] font-semibold text-[#676974] uppercase tracking-wider">
              Commands
            </div>
            {SUPPORTED_SLASH_COMMANDS.map((item) => (
              <button
                key={item.command}
                onClick={() => {
                  setPrompt(`${item.command} `);
                  setShowSlashMenu(false);
                }}
                className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[#252730] text-left transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[#3b82f6] font-semibold">{item.command}</span>
                  <span className="text-[#9da0ac] text-[11.5px] truncate">{item.description}</span>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Composer Card */}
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

          {/* Bottom Actions Row (Harness Studio Exact Layout) */}
          <div className="flex items-center justify-between pt-1">
            {/* Left Controls: Plus & Access Mode */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowSlashMenu(!showSlashMenu)}
                className="w-6 h-6 rounded-full hover:bg-[#252730] text-[#9da0ac] hover:text-[#ededef] flex items-center justify-center transition-colors"
                title="Add file, goal, or command"
              >
                <IconPlus size={15} />
              </button>

              <button
                onClick={() => {
                  const modes = ['Workspace Write', 'Workspace Read', 'Full Access'];
                  const next = modes[(modes.indexOf(mode) + 1) % modes.length];
                  setMode(next);
                }}
                className="flex items-center gap-1 text-[12px] font-medium text-[#9da0ac] hover:text-[#ededef] px-1.5 py-0.5 rounded hover:bg-[#22242c] transition-colors"
              >
                <IconEdit size={12} className="text-[#676974]" />
                <span>{mode}</span>
                <IconChevronDown size={11} className="text-[#676974]" />
              </button>
            </div>

            {/* Right Controls: Model Picker & Send Button */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const models = ['Claude 3.7 Sonnet', 'DeepSeek-V3', 'GPT-4o', 'Ollama Local'];
                  const next = models[(models.indexOf(model) + 1) % models.length];
                  setModel(next);
                }}
                className="flex items-center gap-1 text-[12px] font-medium text-[#9da0ac] hover:text-[#ededef] px-1.5 py-0.5 rounded hover:bg-[#22242c] transition-colors"
              >
                <span>{model}</span>
                <IconChevronDown size={11} className="text-[#676974]" />
              </button>

              <button
                disabled={!prompt.trim()}
                onClick={handleSend}
                className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                  prompt.trim()
                    ? 'bg-[#3b82f6] text-white hover:bg-[#2563eb] shadow-sm'
                    : 'bg-[#252730] text-[#555763] cursor-not-allowed'
                }`}
                title="Send (Enter)"
              >
                <IconArrowUp size={14} className="stroke-[2.5]" />
              </button>
            </div>
          </div>
        </div>

        {/* Usage Readings Centered Below Box */}
        <div className="flex items-center justify-center gap-4 text-[11px] text-[#676974] select-none pt-0.5">
          <span>⏱ 2 turns 21 steps · 219 tok/s</span>
          <span>•</span>
          <span>🛢 915K tok · Cache hit 94%</span>
          <span>•</span>
          <span>◐ 5% ctx</span>
        </div>
      </div>
    </div>
  );
};
