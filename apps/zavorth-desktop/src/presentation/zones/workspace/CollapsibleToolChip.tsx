import React, { useState } from 'react';
import { IconChevronRight, IconChevronDown } from '@tabler/icons-react';

export interface CollapsibleToolChipProps {
  readonly label: string;
  readonly toolName?: string;
  readonly params?: Record<string, unknown>;
  readonly latencyMs?: number;
}

export const CollapsibleToolChip: React.FC<CollapsibleToolChipProps> = ({
  label,
  toolName = 'higgsfield_generate_image',
  params = { prompt: 'duck trying to fly', aspect: '1:1', mode: 'animation' },
  latencyMs = 412,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="flex flex-col gap-1 select-none">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 text-[11.5px] text-[#706d7d] hover:text-[#c4c1d2] transition-colors py-0.5 group w-fit"
      >
        <span>{label}</span>
        {isOpen ? (
          <IconChevronDown size={11} className="text-[#555260] group-hover:text-[#8e8b9a]" />
        ) : (
          <IconChevronRight size={11} className="text-[#555260] group-hover:text-[#8e8b9a]" />
        )}
      </button>

      {isOpen && (
        <div className="p-2.5 bg-[#18171d] border border-[#24232c] rounded-lg text-[11px] font-mono text-[#8a8798] leading-relaxed select-text shadow-sm">
          <div className="flex items-center justify-between pb-1 mb-1 border-b border-[#201f28] text-[#555260] text-[10px]">
            <span>MCP Tool: {toolName}</span>
            <span>{latencyMs}ms</span>
          </div>
          <pre className="overflow-x-auto text-[#b4b1c2]">
            {JSON.stringify(params, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};
