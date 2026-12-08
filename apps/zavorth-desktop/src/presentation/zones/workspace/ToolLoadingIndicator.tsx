import React from 'react';
import { useLocaleTranslator } from '@/core/i18n/useLocaleTranslator';

export interface ToolLoadingIndicatorProps {
  readonly toolId?: string;
  readonly toolAction?: string;
}

export const ToolLoadingIndicator: React.FC<ToolLoadingIndicatorProps> = ({
  toolId = '90681604-3617-47a7-af8c-4cca4ab27c02',
  toolAction = 'generate image, 90681604-3617-47a7...',
}) => {
  const t = useLocaleTranslator();
  return (
    <div className="flex items-center gap-2 text-[11px] font-mono text-zv-muted select-none py-0.5">
      {/* Tiny Animated Triple Pulse Dots */}
      <div className="flex items-center gap-1 shrink-0">
        <span className="w-1 h-1 rounded-full bg-zv-warning-solid animate-pulse" />
        <span className="w-1 h-1 rounded-full bg-zv-warning-solid animate-pulse delay-150" />
        <span className="w-1 h-1 rounded-full bg-zv-warning-solid animate-pulse delay-300" />
      </div>

      <div className="truncate text-zv-muted">
        <span>{t('workspace.loadingTools')} </span>
        <span className="text-zv-secondary">{toolId}</span>
        <span>: {toolAction}</span>
      </div>
    </div>
  );
};
