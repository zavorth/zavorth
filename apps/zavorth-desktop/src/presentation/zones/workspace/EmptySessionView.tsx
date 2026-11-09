import React from 'react';
import { ZavorthMascot } from '../../components/ZavorthMascot';

export interface EmptySessionViewProps {
  readonly onSelectSuggestion?: (prompt: string) => void;
}

export const EmptySessionView: React.FC<EmptySessionViewProps> = ({
  onSelectSuggestion,
}) => {
  const suggestions = [
    'Analyze project architecture and active worktrees',
    'Refactor workspace components to Claude Charcoal tokens',
    'Inspect MCP tool connections and permissions',
    'Run test suite and check regression coverage',
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 select-none">
      <div className="flex flex-col items-center text-center gap-6 max-w-lg w-full -translate-y-6">
        {/* Authentic Zavorth Green Mascot (Floating, No Restrictive Card) */}
        <div className="relative group cursor-pointer">
          <ZavorthMascot size={72} />
        </div>

        {/* Minimalist Refined Welcome Headline */}
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[20px] font-medium text-[#ededef] tracking-tight">
            What would you like to build?
          </h1>
          <p className="text-[13px] text-[#716e7f] leading-normal font-normal">
            Ask a question, start an autonomous agent task, or inspect your workspace.
          </p>
        </div>

        {/* Quick Suggestion Chips (Discreet, Dark Charcoal Pills) */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2 max-w-md">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              onClick={() => onSelectSuggestion?.(suggestion)}
              className="px-3 py-1.5 rounded-full bg-[#1c1b23] hover:bg-[#252430] border border-[#2d2b3a] hover:border-[#3d3b4e] text-[12px] text-[#9a97a8] hover:text-[#ededef] transition-all cursor-pointer shadow-sm text-left truncate max-w-full"
            >
              <span>{suggestion}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
