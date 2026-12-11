import React from 'react';
import { useStore } from '@nanostores/react';
import { IconDeviceDesktop, IconRefresh, IconServer } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { workspaceConnectionStatusStore } from '@/core/gateway/IWorkspaceGatewayPort';
import { getRendererGatewayClient, initializeRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { gatewayStatusStore } from '@/core/shell/LayoutBus';
import { isRemoteGatewayEndpoint } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export const SidebarConnectionStatus: React.FC = () => {
  const t = useTranslator();
  const connectionStatus = useStore(workspaceConnectionStatusStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const isRemote = isRemoteGatewayEndpoint(gatewayStatus?.url);

  const handleReconnect = () => {
    const client = getRendererGatewayClient();
    if (client) {
      void client.connect().catch((error: unknown) => {
        rendererLogger.warn('[SidebarConnectionStatus] Reconnect attempt failed:', error);
      });
      return;
    }

    void initializeRendererGatewayClient().catch((error: unknown) => {
      rendererLogger.warn('[SidebarConnectionStatus] Failed to initialize and connect gateway:', error);
    });
  };

  if (connectionStatus === 'connected' || gatewayStatus?.connected) {
    return (
      <div
        data-testid="sidebar-connection-status"
        className="px-3 py-1.5 shrink-0"
      >
        <div className="flex items-center justify-between gap-2 rounded-full bg-zv-raised/55 px-3 py-1 text-[11px] text-zv-muted">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-zv-success-solid shrink-0" />
            <span className="truncate text-zv-secondary">{t('gateway.connected')}</span>
          </div>
          <span
            data-testid="sidebar-gateway-location-badge"
            className="inline-flex items-center gap-1 text-[10.5px] text-zv-muted shrink-0"
          >
            {isRemote ? <IconServer size={11} stroke={1.6} /> : <IconDeviceDesktop size={11} stroke={1.6} />}
            <span>{isRemote ? t('blocoC.sidebar.gatewayRemote') : t('blocoC.sidebar.gatewayLocal')}</span>
          </span>
        </div>
      </div>
    );
  }

  const isReconnecting = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';

  return (
    <div
      data-testid="sidebar-connection-status"
      className="px-3 py-1.5 shrink-0"
    >
      <div className="flex items-center justify-between gap-2 rounded-full bg-zv-raised/55 px-3 py-1 text-[11px]">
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
            className="inline-flex items-center gap-1 text-[10.5px] text-zv-muted shrink-0"
          >
            {isRemote ? <IconServer size={11} stroke={1.6} /> : <IconDeviceDesktop size={11} stroke={1.6} />}
            <span>{isRemote ? t('blocoC.sidebar.gatewayRemote') : t('blocoC.sidebar.gatewayLocal')}</span>
          </span>
          <button
            type="button"
            onClick={handleReconnect}
            disabled={isReconnecting}
            title={t('offline.retry')}
            aria-label={t('offline.retry')}
            className="text-zv-muted hover:text-zv-primary hover:bg-zv-hover p-0.5 rounded-full transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <IconRefresh size={11} stroke={1.5} className={isReconnecting ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>
    </div>
  );
};
