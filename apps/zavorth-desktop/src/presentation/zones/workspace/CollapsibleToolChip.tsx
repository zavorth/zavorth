import React, { useState } from 'react';
import { IconChevronRight, IconChevronDown, IconEye } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface CollapsibleToolChipProps {
  readonly label: string;
  readonly toolName?: string;
  readonly params?: Record<string, unknown>;
  readonly latencyMs?: number;
  readonly onInspectToolCall?: (payload: { toolName?: string; params?: Record<string, unknown>; latencyMs?: number }) => void;
}

export const CollapsibleToolChip: React.FC<CollapsibleToolChipProps> = ({
  label,
  toolName,
  params,
  latencyMs,
  onInspectToolCall,
}) => {
  const t = useTranslator();
  const [isOpen, setIsOpen] = useState(false);

  const inspectLabel = t('chat.tool.inspect');
  const noDataLabel = t('chat.tool.noData');

  return (
    <div className="flex flex-col gap-1 select-none group/chip">
      <div className="flex items-center gap-2 py-0.5">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1 text-[11.5px] text-zv-muted hover:text-zv-primary transition-colors group cursor-pointer w-fit"
        >
          <span>{label}</span>
          {isOpen ? (
            <IconChevronDown size={11} className="text-zv-disabled group-hover:text-zv-primary" />
          ) : (
            <IconChevronRight size={11} className="text-zv-disabled group-hover:text-zv-primary" />
          )}
        </button>

        {onInspectToolCall && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspectToolCall({ toolName, params, latencyMs });
            }}
            className="opacity-0 group-hover/chip:opacity-100 flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover border border-zv-line-subtle transition-all cursor-pointer"
            title={inspectLabel}
            aria-label={inspectLabel}
            data-testid="tool-chip-inspect"
          >
            <IconEye size={11} />
            <span>{inspectLabel}</span>
          </button>
        )}
      </div>

      {isOpen && (
        <div className="p-2.5 bg-zv-canvas border border-zv-line rounded-lg text-[11px] font-mono text-zv-muted leading-relaxed select-text shadow-zv-sm">
          <div className="flex items-center justify-between pb-1 mb-1 border-b border-zv-line text-zv-disabled text-[10px]">
            <span>{toolName ? `Tool: ${toolName}` : inspectLabel}</span>
            {typeof latencyMs === 'number' && <span>{latencyMs}ms</span>}
          </div>
          {params ? (
            <pre className="overflow-x-auto text-zv-secondary">
              {JSON.stringify(params, null, 2)}
            </pre>
          ) : (
            <span className="text-zv-disabled text-[10.5px]">{noDataLabel}</span>
          )}
        </div>
      )}
    </div>
  );
};
