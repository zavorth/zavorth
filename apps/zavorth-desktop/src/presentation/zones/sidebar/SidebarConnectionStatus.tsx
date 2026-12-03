import React from 'react';
import { useStore } from '@nanostores/react';
import { IconRefresh } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { workspaceConnectionStatusStore } from '@/core/gateway/IWorkspaceGatewayPort';
import { getRendererGatewayClient, initializeRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';

export const SidebarConnectionStatus: React.FC = () => {
  const t = useTranslator();
  const connectionStatus = useStore(workspaceConnectionStatusStore);

  const handleReconnect = () => {
    const client = getRendererGatewayClient();
    if (client) {
      void client.connect().catch((error: unknown) => {
        console.warn('[SidebarConnectionStatus] Reconnect attempt failed:', error);
      });
      return;
    }

    void initializeRendererGatewayClient().catch((error: unknown) => {
      console.warn('[SidebarConnectionStatus] Failed to initialize and connect gateway:', error);
    });
  };

  if (connectionStatus === 'connected') {
    return (
      <div
        data-testid="sidebar-connection-status"
        className="px-3.5 py-1.5 text-[11px] text-zv-muted/80 flex items-center gap-2 border-t border-zv-line/60 shrink-0"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-zv-success/80 shrink-0" />
        <span className="truncate">{t('gateway.connected')}</span>
      </div>
    );
  }

  const isReconnecting = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';

  return (
    <div
      data-testid="sidebar-connection-status"
      className="px-3.5 py-1.5 border-t border-zv-line/60 text-[11px] flex items-center justify-between gap-2 shrink-0"
    >
      <div className="flex items-center gap-2 text-zv-muted min-w-0">
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            isReconnecting ? 'bg-zv-warning/85 animate-pulse' : 'bg-zv-muted/70'
          }`}
        />
        <span className="truncate">
          {isReconnecting ? t('gateway.reconnecting') : t('gateway.disconnected')}
        </span>
      </div>
      <button
        type="button"
        onClick={handleReconnect}
        disabled={isReconnecting}
        title={t('offline.retry')}
        aria-label={t('offline.retry')}
        className="text-zv-muted hover:text-zv-primary hover:bg-zv-hover p-1 rounded transition-colors cursor-pointer disabled:opacity-40 shrink-0"
      >
        <IconRefresh size={12} stroke={1.4} className={isReconnecting ? 'animate-spin' : ''} />
      </button>
    </div>
  );
};
