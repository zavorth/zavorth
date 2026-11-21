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
    <div className="flex-1 flex flex-col items-center justify-center p-6 select-none min-h-full">
      <div className="flex flex-col items-center text-center gap-5 max-w-[440px] w-full">
        <div className="relative group cursor-pointer transition-transform hover:scale-105 duration-300">
          <div className="absolute -inset-4 rounded-full bg-zv-accent/10 blur-2xl opacity-35 pointer-events-none" />
          <ZavorthMascot size={54} />
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="text-[20px] font-semibold text-zv-primary tracking-tight">
            {headline}
          </h1>
          <p className="text-[12.5px] text-zv-muted/85 leading-relaxed font-normal max-w-[380px] mx-auto">
            {t('chat.empty.subtitle')}
          </p>
        </div>

        <div className="flex flex-col items-stretch gap-2 w-full max-w-[380px]">
          {subtlePrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectSuggestion?.(prompt)}
              className="group px-3.5 py-2.5 rounded-xl bg-zv-raised/45 hover:bg-zv-raised border border-zv-line/70 hover:border-zv-line-strong text-[12px] leading-snug text-zv-secondary hover:text-zv-primary transition-all cursor-pointer text-left flex items-center justify-between gap-2"
            >
              <span>{prompt}</span>
              <span className="text-[11px] font-mono text-zv-muted/0 group-hover:text-zv-muted transition-colors shrink-0">
                ↵
              </span>
            </button>
          ))}
        </div>

        {/* Quiet Gateway status pill */}
        <div
          data-testid="home-gateway-status"
          className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zv-raised/40 border border-zv-line/70 text-[11px] text-zv-muted mt-1"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              connectionStatus === 'connected'
                ? 'bg-emerald-500'
                : isReconnecting
                ? 'bg-amber-500 animate-pulse'
                : 'bg-zv-muted'
            }`}
          />
          <span>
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
              className="text-zv-secondary hover:text-zv-primary hover:underline cursor-pointer disabled:opacity-50 ml-0.5 font-medium"
            >
              {t('offline.retry')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
