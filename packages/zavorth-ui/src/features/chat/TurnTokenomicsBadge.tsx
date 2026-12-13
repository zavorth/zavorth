import React, { useState } from 'react';
import { useTranslator } from '../../i18n';
import type { TurnTokenomics } from './types';

export interface TurnTokenomicsBadgeProps {
  readonly tokenomics: TurnTokenomics;
  readonly className?: string;
}

function formatCompactModelName(raw: string): string {
  const trimmed = raw.trim();
  const slashIdx = trimmed.lastIndexOf('/');
  return slashIdx >= 0 && slashIdx < trimmed.length - 1
    ? trimmed.slice(slashIdx + 1)
    : trimmed;
}

function formatCompactTokens(total: number): string {
  if (total >= 1000) {
    return `${(total / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return total.toLocaleString('en');
}

export const TurnTokenomicsBadge: React.FC<TurnTokenomicsBadgeProps> = ({
  tokenomics,
  className = '',
}) => {
  const t = useTranslator();
  const [isExpanded, setIsExpanded] = useState(false);

  const totalTokens =
    tokenomics.promptTokens +
    tokenomics.reasoningTokens +
    tokenomics.completionTokens +
    (tokenomics.cacheReadTokens || 0);

  const costFormatted =
    tokenomics.costCents < 1
      ? `${tokenomics.costCents.toFixed(2)}¢`
      : `$${(tokenomics.costCents / 100).toFixed(4)}`;

  const compactModel = formatCompactModelName(tokenomics.modelName);

  return (
    <div className={`relative text-[11px] select-none text-zv-muted/75 ${className}`}>
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="inline-flex items-center gap-1.5 rounded-full bg-zv-sunken/55 hover:bg-zv-hover/80 px-2.5 py-0.5 text-zv-muted hover:text-zv-secondary transition-colors cursor-pointer tabular-nums"
        title={`${tokenomics.modelName} · ${t('chat.tokenomics.hint')}`}
      >
        <span className="font-medium text-zv-secondary/90">{compactModel}</span>
        <span className="opacity-45">·</span>
        <span>{formatCompactTokens(totalTokens)} {t('common.tokens')}</span>
        <span className="opacity-45">·</span>
        <span>{costFormatted}</span>
        {tokenomics.durationMs ? (
          <>
            <span className="opacity-45">·</span>
            <span>{(tokenomics.durationMs / 1000).toFixed(1)}{t('common.seconds')}</span>
          </>
        ) : null}
      </button>

      {/* Expanded Breakdown Popover */}
      {isExpanded && (
        <div className="mt-1.5 p-2.5 rounded-xl bg-zv-raised border border-zv-line text-[11px] flex flex-col gap-1 w-64 shadow-zv-md animate-in fade-in zoom-in-95 duration-100">
          <div className="flex items-center justify-between pb-1.5 border-b border-zv-line-subtle text-zv-secondary font-medium">
            <span className="truncate pr-2" title={tokenomics.modelName}>{tokenomics.modelName}</span>
            <span className="text-zv-primary tabular-nums shrink-0">{costFormatted}</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zv-muted">{t('chat.tokenomics.prompt')}</span>
            <span className="text-zv-primary tabular-nums">{tokenomics.promptTokens.toLocaleString('en')}</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zv-muted">{t('chat.tokenomics.reasoning')}</span>
            <span className="text-zv-secondary tabular-nums">{tokenomics.reasoningTokens.toLocaleString('en')}</span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zv-muted">{t('chat.tokenomics.completion')}</span>
            <span className="text-zv-primary tabular-nums">{tokenomics.completionTokens.toLocaleString('en')}</span>
          </div>

          {typeof tokenomics.cacheReadTokens === 'number' && tokenomics.cacheReadTokens > 0 && (
            <div className="flex items-center justify-between text-zv-success">
              <span>{t('chat.tokenomics.cacheHits')}</span>
              <span className="tabular-nums">{tokenomics.cacheReadTokens.toLocaleString('en')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
