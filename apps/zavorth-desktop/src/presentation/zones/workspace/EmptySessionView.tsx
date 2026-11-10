import React from 'react';
import { useStore } from '@nanostores/react';
import {
  IconSun,
  IconFolder,
  IconFileSearch,
  IconSparkles,
  IconArrowRight,
} from '@tabler/icons-react';
import { ZavorthMascot } from '../../components/ZavorthMascot';
import { activeWorkspaceStore } from '@/core/session/SessionBus';

export interface EmptySessionViewProps {
  readonly onSelectSuggestion?: (prompt: string) => void;
}

export const EmptySessionView: React.FC<EmptySessionViewProps> = ({
  onSelectSuggestion,
}) => {
  const activeWorkspace = useStore(activeWorkspaceStore);

  const starterCards = [
    {
      id: 'optimize',
      icon: <IconSun size={15} className="text-[#e5a93c]" />,
      title: 'Optimize project workflow',
      description: 'Audit tasks, roadmap priorities, and sprint backlog',
      prompt: 'Review active issues and optimize project backlog priorities.',
    },
    {
      id: 'git',
      icon: <IconFolder size={15} className="text-[#388bfd]" />,
      title: 'Inspect workspace changes',
      description: 'Review unstaged diffs, branches, and worktree health',
      prompt: 'Run git status and inspect recent changes in this workspace.',
    },
    {
      id: 'insights',
      icon: <IconFileSearch size={15} className="text-[#a855f7]" />,
      title: 'Find insights in codebase',
      description: 'Deep architectural scan and contract dependency mapping',
      prompt: 'Analyze codebase architecture and locate key contract definitions.',
    },
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 select-none">
      <div className="flex flex-col items-center text-center gap-6 max-w-lg w-full -translate-y-4">
        {/* Authentic Zavorth Green Mascot (Floating with Soft Green Glow, No Confining Card) */}
        <div className="relative group cursor-pointer transition-transform hover:scale-105 duration-200">
          <ZavorthMascot size={64} />
        </div>

        {/* Dynamic Project Welcome Headline (Codex & Claude Desktop Standard) */}
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[21px] font-medium text-[#ededef] tracking-tight">
            What are we building in {activeWorkspace.name}?
          </h1>
          <p className="text-[13px] text-[#787586] leading-normal font-normal">
            Ask a question, start an autonomous engineering task, or inspect tools.
          </p>
        </div>

        {/* Claude / Codex Starter Cards (Clean Charcoal Cards with Minimal Hover) */}
        <div className="grid grid-cols-1 gap-2 w-full max-w-md pt-1">
          {starterCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectSuggestion?.(card.prompt)}
              className="flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl bg-[#18171f] hover:bg-[#201f2b] border border-[#262432] hover:border-[#383549] transition-all cursor-pointer text-left group shadow-sm"
            >
              <div className="w-8 h-8 rounded-lg bg-[#22202c] group-hover:bg-[#2a2838] flex items-center justify-center shrink-0 transition-colors">
                {card.icon}
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-[12.5px] font-medium text-[#ededef] group-hover:text-white transition-colors truncate">
                  {card.title}
                </div>
                <div className="text-[11px] text-[#716e7f] group-hover:text-[#8e8a9d] transition-colors truncate">
                  {card.description}
                </div>
              </div>

              <IconArrowRight
                size={13}
                className="text-[#4e4c5b] group-hover:text-[#a09dae] group-hover:translate-x-0.5 transition-all shrink-0"
              />
            </button>
          ))}
        </div>

        {/* Secondary Discreet Link: Customize with plugins */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => onSelectSuggestion?.('List available MCP plugins and skills connected to this workspace')}
            className="flex items-center gap-1.5 text-[11.5px] text-[#6d6b7b] hover:text-[#ededef] transition-colors cursor-pointer"
          >
            <IconSparkles size={12} className="text-[#a855f7]" />
            <span>Customize with plugins & skills</span>
          </button>
        </div>
      </div>
    </div>
  );
};
