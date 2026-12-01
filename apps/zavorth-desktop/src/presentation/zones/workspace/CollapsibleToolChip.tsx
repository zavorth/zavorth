import React, { useState } from 'react';
import { IconChevronRight, IconEye } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface CollapsibleToolChipProps {
  readonly label: string;
  readonly toolName?: string;
  readonly params?: Record<string, unknown>;
  readonly latencyMs?: number;
  readonly onInspectToolCall?: (payload: {
    readonly toolName?: string;
    readonly params?: Record<string, unknown>;
    readonly latencyMs?: number;
  }) => void;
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
    <div className="flex flex-col gap-0.5 select-none group/chip text-[12px]">
      {/* Calm 1-line Trigger Row: quiet, borderless, subtle rotating chevron */}
      <div className="flex items-center gap-2 py-0.5 min-w-0">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1.5 text-[12px] text-zv-muted hover:text-zv-secondary transition-colors group cursor-pointer min-w-0 max-w-full w-fit border-none bg-transparent p-0 text-left"
          aria-expanded={isOpen}
        >
          <IconChevronRight
            size={11}
            stroke={1.6}
            className={`shrink-0 text-zv-muted group-hover:text-zv-secondary transition-transform duration-150 ${
              isOpen ? 'rotate-90 text-zv-secondary' : ''
            }`}
          />
          <span className="truncate">{label}</span>
          {typeof latencyMs === 'number' && latencyMs > 0 && (
            <span className="font-mono text-[10.5px] text-zv-muted/70 shrink-0">
              ({latencyMs}ms)
            </span>
          )}
        </button>

        {onInspectToolCall && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInspectToolCall({ toolName, params, latencyMs });
            }}
            className="opacity-0 group-hover/chip:opacity-100 group-focus-within/chip:opacity-100 focus-visible:opacity-100 flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] text-zv-muted hover:text-zv-secondary hover:bg-zv-hover border border-zv-line-subtle transition-all cursor-pointer shrink-0"
            title={inspectLabel}
            aria-label={inspectLabel}
            data-testid="tool-chip-inspect"
          >
            <IconEye size={11} />
            <span>{inspectLabel}</span>
          </button>
        )}
      </div>

      {/* Accordion Drawer: Structured Details */}
      {isOpen && (
        <div className="ml-4 mt-0.5 mb-1 p-2 bg-zv-canvas/80 border border-zv-line rounded-lg text-[11px] font-mono text-zv-secondary leading-relaxed select-text">
          <div className="flex items-center justify-between pb-1 mb-1 border-b border-zv-line-subtle text-zv-muted text-[10px]">
            <span>{toolName || inspectLabel}</span>
            {typeof latencyMs === 'number' && <span>{latencyMs}ms</span>}
          </div>
          {params ? (
            <pre className="overflow-x-auto max-h-64 overflow-y-auto custom-scrollbar text-zv-secondary">
              {JSON.stringify(params, null, 2)}
            </pre>
          ) : (
            <span className="text-zv-muted text-[10.5px]">{noDataLabel}</span>
          )}
        </div>
      )}
    </div>
  );
};
