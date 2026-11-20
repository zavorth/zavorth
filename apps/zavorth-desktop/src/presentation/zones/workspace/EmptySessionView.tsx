import React from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { ZavorthMascot } from '../../components/ZavorthMascot';
import { activeWorkspaceStore } from '../../../core/session/SessionBus';
import { workspaceConnectionStatusStore } from '../../../core/gateway/IWorkspaceGatewayPort';
import { getRendererGatewayClient, initializeRendererGatewayClient } from '../../../core/gateway/RendererGatewayClient';

export interface EmptySessionViewProps {
  readonly onSelectSuggestion?: (prompt: string) => void;
}

export const EmptySessionView: React.FC<EmptySessionViewProps> = ({
  onSelectSuggestion,
}) => {
  const t = useTranslator();
  const activeWorkspace = useStore(activeWorkspaceStore);
  const connectionStatus = useStore(workspaceConnectionStatusStore);

  const isReconnecting = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';

  const handleReconnect = () => {
    const client = getRendererGatewayClient();
    if (client) {
      void client.connect().catch((error: unknown) => {
        console.warn('[EmptySessionView] Reconnect attempt failed:', error);
      });
      return;
    }

    void initializeRendererGatewayClient().catch((error: unknown) => {
      console.warn('[EmptySessionView] Failed to initialize and connect gateway:', error);
    });
  };

  const trimmedName = activeWorkspace.name?.trim() ?? '';
  const headline = trimmedName
    ? t('chat.empty.headline', { workspace: trimmedName })
    : t('chat.empty.headlineNeutral');

  const subtlePrompts = [
    t('chat.empty.suggestion.audit'),
    t('chat.empty.suggestion.architecture'),
    t('chat.empty.suggestion.tests'),
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 select-none">
      <div className="flex flex-col items-center text-center gap-5 max-w-lg w-full -translate-y-8 animate-in fade-in duration-200">
        <div className="relative group cursor-pointer transition-transform hover:scale-105 duration-300">
          <ZavorthMascot size={68} />
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="text-[20px] font-medium text-zv-primary tracking-tight">
            {headline}
          </h1>
          <p className="text-[13px] text-zv-muted leading-normal font-normal">
            {t('chat.empty.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-2 max-w-md">
          {subtlePrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectSuggestion?.(prompt)}
              className="px-3 py-1.5 rounded-full bg-zv-canvas hover:bg-zv-hover border border-zv-line hover:border-zv-line-strong text-[11.5px] text-zv-secondary hover:text-zv-primary transition-all cursor-pointer shadow-zv-sm text-left truncate max-w-full"
            >
              <span>{prompt}</span>
            </button>
          ))}
        </div>

        {/* Bottom Gateway status indicator (matching legacy desktop placement on initial screen) */}
        <div
          data-testid="home-gateway-status"
          className="flex items-center gap-2 text-[11px] text-zv-muted pt-4"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              connectionStatus === 'connected'
                ? 'bg-emerald-500'
                : isReconnecting
                ? 'bg-amber-500 animate-pulse'
                : 'bg-zv-muted'
            }`}
          />
          <span className="font-medium text-zv-secondary">
            {connectionStatus === 'connected'
              ? t('gateway.connected')
              : isReconnecting
              ? t('gateway.reconnecting')
              : t('gateway.disconnected')}
          </span>
          {connectionStatus !== 'connected' && (
            <button
              type="button"
              onClick={handleReconnect}
              disabled={isReconnecting}
              className="text-zv-primary hover:underline cursor-pointer disabled:opacity-50 ml-1 font-normal"
            >
              {t('offline.retry')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
