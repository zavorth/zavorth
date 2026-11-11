import React, { useState } from 'react';
import type { TurnTokenomics } from './types';

export interface TurnTokenomicsBadgeProps {
  readonly tokenomics: TurnTokenomics;
  readonly className?: string;
}

export const TurnTokenomicsBadge: React.FC<TurnTokenomicsBadgeProps> = ({
  tokenomics,
  className = '',
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const totalTokens =
    tokenomics.promptTokens +
    tokenomics.reasoningTokens +
    tokenomics.completionTokens +
    (tokenomics.cacheReadTokens || 0);

  const costFormatted =
    tokenomics.costCents < 1
      ? `${(tokenomics.costCents * 10).toFixed(2)}¢`
      : `$${(tokenomics.costCents / 100).toFixed(4)}`;

  return (
    <div className={`text-[10.5px] font-mono select-none text-zv-muted ${className}`}>
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center gap-2 px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-secondary transition-colors cursor-pointer border border-transparent hover:border-zv-line-subtle"
        title="View turn tokenomics, reasoning tokens, and cost breakdown"
      >
        <span className="text-zv-secondary font-medium">{tokenomics.modelName}</span>
        <span>•</span>
        <span>{totalTokens.toLocaleString('en-US')} tokens</span>
        <span>•</span>
        <span className="text-zv-accent">{costFormatted}</span>
        {tokenomics.durationMs && (
          <>
            <span>•</span>
            <span>{(tokenomics.durationMs / 1000).toFixed(1)}s</span>
          </>
        )}
      </button>

      {/* Expanded Breakdown Popover */}
      {isExpanded && (
        <div className="mt-1.5 p-2 rounded-lg bg-zv-sunken border border-zv-line-subtle text-[11px] flex flex-col gap-1 w-64 shadow-zv-md animate-in fade-in zoom-in-95 duration-100">
          <div className="flex items-center justify-between pb-1 border-b border-zv-line-subtle text-zv-secondary font-medium">
            <span>Turn Telemetry</span>
            <span className="text-zv-accent">{costFormatted}</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zv-muted">Prompt:</span>
            <span className="text-zv-primary font-mono">{tokenomics.promptTokens.toLocaleString('en-US')}</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zv-muted">Reasoning (Thinking):</span>
            <span className="text-zv-accent font-mono">{tokenomics.reasoningTokens.toLocaleString('en-US')}</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zv-muted">Completion:</span>
            <span className="text-zv-primary font-mono">{tokenomics.completionTokens.toLocaleString('en-US')}</span>
          </div>

          {typeof tokenomics.cacheReadTokens === 'number' && tokenomics.cacheReadTokens > 0 && (
            <div className="flex items-center justify-between text-zv-success">
              <span>Cache Hits:</span>
              <span className="font-mono">{tokenomics.cacheReadTokens.toLocaleString('en-US')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
