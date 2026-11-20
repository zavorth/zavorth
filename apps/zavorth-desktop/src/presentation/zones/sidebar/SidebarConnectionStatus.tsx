import React from 'react';
import { useStore } from '@nanostores/react';
import { IconWifiOff, IconRefresh, IconLoader2 } from '@tabler/icons-react';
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
        <div className="px-5 py-2 text-[11px] text-zv-muted flex items-center gap-2 border-t border-zv-line">
            <div className="w-1.5 h-1.5 rounded-full bg-zv-accent" />
            {t('gateway.connected' as any) || 'Gateway Connected'}
        </div>
    );
  }

  const isReconnecting = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';
  
  return (
    <div className="px-5 py-2 border-t border-zv-line text-[11px] flex items-center justify-between">
      <div className="flex items-center gap-2 text-zv-primary">
        {isReconnecting ? (
          <IconLoader2 size={13} className="text-zv-accent animate-spin" />
        ) : (
          <IconWifiOff size={13} className="text-zv-accent" />
        )}
        <span className="font-medium">
          {isReconnecting ? (t('gateway.reconnecting' as any) || 'Reconnecting...') : (t('gateway.disconnected' as any) || 'Disconnected')}
        </span>
      </div>
      <button
        type="button"
        onClick={handleReconnect}
        disabled={isReconnecting}
        className="text-zv-secondary hover:text-zv-primary hover:bg-zv-hover px-1.5 py-0.5 rounded transition-colors"
      >
        <IconRefresh size={12} className={isReconnecting ? 'animate-spin' : ''} />
      </button>
    </div>
  );
};
