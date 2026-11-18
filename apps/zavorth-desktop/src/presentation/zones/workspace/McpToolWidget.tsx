import React, { useState } from 'react';
import {
  IconExternalLink,
  IconArrowsMaximize,
  IconMinus,
  IconPlayerPlay,
  IconPlayerPause,
} from '@tabler/icons-react';
import { Icon } from '@zavorth/ui';
import { useTranslator } from '@zavorth/ui';

export interface McpToolWidgetProps {
  readonly serverName?: string;
  readonly toolName?: string;
  readonly promptDescription?: string;
  readonly modelName?: string;
  readonly initialStatus?: 'in_progress' | 'complete';
  readonly executionId?: string;
  readonly fps?: number;
  readonly aspectRatio?: string;
  readonly onToggleStatus?: (status: 'in_progress' | 'complete') => void;
}

export const McpToolWidget: React.FC<McpToolWidgetProps> = ({
  serverName,
  toolName,
  promptDescription,
  modelName,
  initialStatus = 'complete',
  executionId,
  fps = 24,
  aspectRatio = '1:1',
  onToggleStatus,
}) => {
  const t = useTranslator();
  const [status, setStatus] = useState<'in_progress' | 'complete'>(initialStatus);
  const [isPlaying, setIsPlaying] = useState(false);

  const handleStatusToggle = () => {
    const nextStatus = status === 'in_progress' ? 'complete' : 'in_progress';
    setStatus(nextStatus);
    onToggleStatus?.(nextStatus);
  };

  const readyLabel = t('chat.empty.ready');

  return (
    <div className="w-full bg-zv-canvas border border-zv-line rounded-xl overflow-hidden my-2 select-none transition-all" data-testid="mcp-tool-widget">
      {/* Sleek integrated header bar */}
      <div className="h-7 px-3 border-b border-zv-line flex items-center justify-between text-[11.5px] bg-zv-canvas/80">
        <div className="flex items-center gap-1.5 min-w-0">
          {serverName && (
            <span className="text-zv-primary font-medium truncate">
              {t('mcp.widget.from')}{serverName}
            </span>
          )}
          {toolName && <span className="text-zv-muted truncate">{toolName}</span>}
        </div>

        <div className="flex items-center gap-1 text-zv-muted">
          <button
            type="button"
            className="p-1 hover:text-zv-primary rounded transition-colors cursor-pointer"
            title={t('mcp.widget.openNewWindow')}
            aria-label={t('mcp.widget.openNewWindow')}
          >
            <IconExternalLink size={12} />
          </button>
          <button
            type="button"
            className="p-1 hover:text-zv-primary rounded transition-colors cursor-pointer"
            title={t('action.maximize')}
            aria-label={t('action.maximize')}
          >
            <IconArrowsMaximize size={12} />
          </button>
          <button
            type="button"
            className="p-1 hover:text-zv-primary rounded transition-colors cursor-pointer"
            title={t('action.minimize')}
            aria-label={t('action.minimize')}
          >
            <IconMinus size={12} />
          </button>
        </div>
      </div>

      {/* Seamless Integrated Media Canvas */}
      <div className="relative w-full h-[180px] bg-zv-code overflow-hidden flex flex-col justify-between p-3">
        {/* Subtle Ambient Film Grain / Vignette */}
        <div className="absolute inset-0 bg-radial from-transparent via-zv-code/40 to-zv-sunken pointer-events-none" />

        {/* Top Floating Discreet Status Chip */}
        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={handleStatusToggle}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium transition-all cursor-pointer ${
              status === 'in_progress'
                ? 'bg-zv-warning-soft border border-zv-line-warning text-zv-warning'
                : 'bg-zv-success-soft border border-zv-line-success text-zv-success'
            }`}
            title={t('mcp.widget.toggleStatus')}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                status === 'in_progress' ? 'bg-zv-warning-solid animate-pulse' : 'bg-zv-success-solid'
              }`}
            />
            <span>{status === 'in_progress' ? 'In progress' : readyLabel}</span>
          </button>

          {executionId && (
            <span className="text-[10px] font-mono text-zv-disabled">
              ID: {executionId}
            </span>
          )}
        </div>

        {/* Center Canvas Preview: Minimal, Realistic Generative Stage */}
        <div className="relative z-10 self-center my-auto flex flex-col items-center justify-center gap-2 text-center">
          {status === 'in_progress' ? (
            <div className="flex flex-col items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-zv-canvas border border-zv-line flex items-center justify-center shadow-zv-md">
                <Icon name="chrome.photo" size={20} className="text-zv-muted" />
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="text-[11px] font-mono text-zv-muted">
                  Processing media stream...
                </span>
                <div className="w-32 h-0.5 rounded-full bg-zv-raised overflow-hidden">
                  <div className="w-[40%] h-full bg-zv-warning-solid rounded-full animate-pulse" />
                </div>
              </div>
            </div>
          ) : (
            <div className="relative group cursor-pointer">
              <div className="w-12 h-12 rounded-xl bg-zv-canvas border border-zv-line flex items-center justify-center shadow-zv-lg">
                <Icon name="chrome.photo" size={24} className="text-zv-muted" />
              </div>
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                className="absolute inset-0 bg-zv-scrim rounded-xl flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                {isPlaying ? (
                  <IconPlayerPause size={14} className="text-zv-inverse" />
                ) : (
                  <IconPlayerPlay size={14} className="text-zv-inverse" />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Bottom Metadata Inside Canvas (Minimal & Discreet) */}
        <div className="relative z-10 flex items-center justify-between text-[10.5px] text-zv-muted select-none">
          <div className="flex items-center gap-2.5">
            {modelName && <span className="font-mono text-zv-muted">{modelName}</span>}
            <span className="flex items-center gap-1">
              <Icon name="chrome.eye" size={11} />
              {t('mcp.widget.views')}
            </span>
            <span>⤢ {aspectRatio}</span>
          </div>

          <span className="font-mono text-[10px] text-zv-disabled">{fps} fps</span>
        </div>
      </div>

      {/* Caption Description Underneath */}
      {promptDescription && (
        <div className="p-2.5 border-t border-zv-line text-[11.5px] leading-relaxed text-zv-muted bg-zv-canvas">
          {promptDescription}
        </div>
      )}
    </div>
  );
};
