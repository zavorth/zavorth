import React from 'react';
import { useStore } from '@nanostores/react';
import { ZavorthMascot } from '../../components/ZavorthMascot';
import { activeWorkspaceStore } from '@/core/session/SessionBus';

export interface EmptySessionViewProps {
  readonly onSelectSuggestion?: (prompt: string) => void;
}

export const EmptySessionView: React.FC<EmptySessionViewProps> = ({
  onSelectSuggestion,
}) => {
  const activeWorkspace = useStore(activeWorkspaceStore);

  const subtlePrompts = [
    'Audit recent git commits and worktree health',
    'Analyze codebase architecture and module boundaries',
    'Run test suite and check regression coverage',
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 select-none">
      <div className="flex flex-col items-center text-center gap-5 max-w-lg w-full -translate-y-8 animate-in fade-in duration-200">
        {/* Authentic Zavorth Green Mascot (Floating with Subtle Zero-G Levitation) */}
        <div className="relative group cursor-pointer transition-transform hover:scale-105 duration-300">
          <ZavorthMascot size={68} />
        </div>

        {/* Dynamic Project Welcome Headline (Codex Desktop Exact) */}
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[20px] font-medium text-[#ededef] tracking-tight">
            What are we building in {activeWorkspace.name}?
          </h1>
          <p className="text-[13px] text-[#787586] leading-normal font-normal">
            Ask a question, start an autonomous engineering task, or inspect tools.
          </p>
        </div>

        {/* Minimalist Monochrome Prompt Suggestions (Quiet Charcoal, Zero Noisy Cards) */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2 max-w-md">
          {subtlePrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectSuggestion?.(prompt)}
              className="px-3 py-1.5 rounded-full bg-[#1c1b24] hover:bg-[#252431] border border-[#272635] hover:border-[#38374a] text-[11.5px] text-[#8e8a9d] hover:text-[#ededef] transition-all cursor-pointer shadow-sm text-left truncate max-w-full"
            >
              <span>{prompt}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
