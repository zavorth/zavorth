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
        className="flex items-center gap-1.5 text-[12px] text-[#8e8b9a] hover:text-[#f0edf5] transition-colors py-0.5 group w-fit"
      >
        <span>{label}</span>
        {isOpen ? (
          <IconChevronDown size={13} className="text-[#6e6b78] group-hover:text-[#a09da8]" />
        ) : (
          <IconChevronRight size={13} className="text-[#6e6b78] group-hover:text-[#a09da8]" />
        )}
      </button>

      {isOpen && (
        <div className="p-3 bg-[#1c1b21] border border-[#2a2933] rounded-xl text-[11.5px] font-mono text-[#a09da8] leading-relaxed select-text shadow-inner">
          <div className="flex items-center justify-between pb-1 mb-1 border-b border-[#25242d] text-[#6e6b78] text-[10.5px]">
            <span>MCP Tool: {toolName}</span>
            <span>{latencyMs}ms</span>
          </div>
          <pre className="overflow-x-auto text-[#c0bdd0]">
            {JSON.stringify(params, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};
