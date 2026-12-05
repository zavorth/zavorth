import React from 'react';
import { useStore } from '@nanostores/react';
import { IconDeviceDesktop, IconRefresh, IconServer } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { workspaceConnectionStatusStore } from '@/core/gateway/IWorkspaceGatewayPort';
import { initializeGateway, isGatewayInitialized } from '@/core/gateway/GatewayInit';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { gatewayStatusStore } from '@/core/shell/LayoutBus';
import { isRemoteGatewayEndpoint } from '@/core/gateway/gatewayHttpClient';

export const SidebarConnectionStatus: React.FC = () => {
  const t = useTranslator();
  const connectionStatus = useStore(workspaceConnectionStatusStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const isRemote = isRemoteGatewayEndpoint(gatewayStatus?.url);

  const handleReconnect = () => {
    void (async () => {
      try {
        const client = getRendererGatewayClient();
        if (client && client.state !== 'connected') {
          await client.connect();
        }
        // A failed first boot leaves the client created but the chat event
        // handlers unregistered; retrying the full initialization is what
        // makes the offline shell recover without a page reload.
        if (!isGatewayInitialized()) {
          await initializeGateway();
        }
      } catch (error) {
        console.warn('[SidebarConnectionStatus] Reconnect attempt failed:', error);
      }
    })();
  };

  if (connectionStatus === 'connected' || gatewayStatus?.connected) {
    return (
      <div
        data-testid="sidebar-connection-status"
        className="px-3.5 py-1.5 text-[11px] text-zv-muted flex items-center justify-between gap-2 border-t border-zv-line/60 shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full bg-zv-success-solid shrink-0" />
          <span className="truncate">{t('gateway.connected')}</span>
        </div>
        <span
          data-testid="sidebar-gateway-location-badge"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zv-sunken border border-zv-line text-[10px] text-zv-secondary shrink-0"
        >
          {isRemote ? <IconServer size={10} /> : <IconDeviceDesktop size={10} />}
          <span>{isRemote ? t('blocoC.sidebar.gatewayRemote') : t('blocoC.sidebar.gatewayLocal')}</span>
        </span>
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
            isReconnecting ? 'bg-zv-warning-solid animate-pulse' : 'bg-zv-muted/70'
          }`}
        />
        <span className="truncate">
          {isReconnecting ? t('gateway.reconnecting') : t('blocoC.sidebar.gatewayOffline')}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span
          data-testid="sidebar-gateway-location-badge"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zv-sunken border border-zv-line text-[10px] text-zv-secondary shrink-0"
        >
          {isRemote ? <IconServer size={10} /> : <IconDeviceDesktop size={10} />}
          <span>{isRemote ? t('blocoC.sidebar.gatewayRemote') : t('blocoC.sidebar.gatewayLocal')}</span>
        </span>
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
    </div>
  );
};
