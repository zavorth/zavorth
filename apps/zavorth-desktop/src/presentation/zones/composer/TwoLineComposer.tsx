import React, { useState } from 'react';
import {
  IconArrowUp,
  IconPaperclip,
  IconSlash,
  IconShieldCheck,
  IconSparkles,
} from '@tabler/icons-react';
import { SUPPORTED_SLASH_COMMANDS } from '@/core/bridge/HarnessGateway';
import { addMessageToActiveSession } from '@/core/session/SessionBus';
import { Button } from '@/presentation/ui-kit/Button';
import { Badge } from '@/presentation/ui-kit/Badge';

export const TwoLineComposer: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [permissionMode, setPermissionMode] = useState<'auto' | 'review' | 'safe'>('auto');
  const [showSlashPalette, setShowSlashPalette] = useState(false);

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
    setShowSlashPalette(false);

    // Simulate Agent response
    setTimeout(() => {
      addMessageToActiveSession({
        id: `msg-${Date.now() + 1}`,
        role: 'assistant',
        content: `Acknowledged: "${trimmed}". Executing within sovereign cleanroom boundaries.`,
        timestamp: Date.now(),
        thoughts: 'Verifying permissions and environment preconditions.',
      });
    }, 600);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === '/' && prompt === '') {
      setShowSlashPalette(true);
    }
  };

  const selectSlashCommand = (command: string) => {
    setPrompt(`${command} `);
    setShowSlashPalette(false);
  };

  return (
    <div className="relative px-4 pb-4 pt-1 bg-[#18181b] select-none">
      {/* Floating Slash Palette Popover */}
      {showSlashPalette && (
        <div className="absolute bottom-full left-4 mb-2 w-80 bg-[#202023] border border-[#27272a] rounded-lg shadow-2xl p-1.5 z-20 flex flex-col gap-1 text-xs">
          <div className="px-2 py-1 text-[10px] font-semibold text-[#71717a] uppercase tracking-wider">
            Commands
          </div>
          {SUPPORTED_SLASH_COMMANDS.map((item) => (
            <button
              key={item.command}
              onClick={() => selectSlashCommand(item.command)}
              className="flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-[#27272a] text-left transition-colors"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-[#d97706] font-semibold">{item.command}</span>
                <span className="text-[#a1a1aa] text-[11px] truncate">{item.description}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Main Composer Box */}
      <div className="bg-[#202023] border border-[#27272a] focus-within:border-[#3f3f46] rounded-lg overflow-hidden transition-colors shadow-sm">
        {/* Upper Line: Context Chips & Fast Triggers */}
        <div className="flex items-center justify-between px-3 pt-2 text-[11px] text-[#71717a] border-b border-[#27272a]/60">
          <div className="flex items-center gap-1.5 pb-1.5 overflow-x-auto">
            <button
              onClick={() => setShowSlashPalette(!showSlashPalette)}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#27272a] hover:bg-[#323236] text-[#a1a1aa] transition-colors"
            >
              <IconSlash size={12} className="text-[#d97706]" />
              <span>Commands</span>
            </button>
            <button
              onClick={() => setPrompt((prev) => `${prev} @`)}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#27272a] hover:bg-[#323236] text-[#a1a1aa] transition-colors"
            >
              <span>@ Mention file</span>
            </button>
          </div>

          <div className="flex items-center gap-2 pb-1.5">
            <button
              onClick={() => {
                const modes: ('auto' | 'review' | 'safe')[] = ['auto', 'review', 'safe'];
                const next = modes[(modes.indexOf(permissionMode) + 1) % modes.length];
                setPermissionMode(next);
              }}
              className="flex items-center gap-1 cursor-pointer"
              title="Click to toggle execution permission mode"
            >
              <Badge variant={permissionMode === 'auto' ? 'emerald' : permissionMode === 'review' ? 'amber' : 'rose'}>
                <IconShieldCheck size={11} />
                <span className="capitalize">{permissionMode}-Approve</span>
              </Badge>
            </button>
          </div>
        </div>

        {/* Lower Line: Prompt Input & Send Trigger */}
        <div className="p-3 flex items-end gap-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Zavorth or press '/' for commands..."
            rows={2}
            className="flex-1 bg-transparent border-0 outline-none resize-none text-xs text-[#f4f4f5] placeholder-[#71717a] font-normal leading-relaxed"
          />

          <div className="flex items-center gap-1.5">
            <button
              className="p-1.5 text-[#71717a] hover:text-[#f4f4f5] hover:bg-[#27272a] rounded"
              title="Attach File or Screenshot"
            >
              <IconPaperclip size={15} />
            </button>
            <Button
              variant={prompt.trim() ? 'primary' : 'secondary'}
              size="icon"
              disabled={!prompt.trim()}
              onClick={handleSend}
              className="w-7 h-7 rounded"
              title="Send Prompt (Cmd+Enter)"
            >
              <IconArrowUp size={15} className="stroke-[2.5]" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
