import React, { useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { IconWifiOff, IconRefresh, IconLoader2 } from '@tabler/icons-react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import { workspaceConnectionStatusStore } from '@/core/gateway/IWorkspaceGatewayPort';
import { $composerQueueRoot } from '@/core/composer/composerQueueStore';
import { getRendererGatewayClient, initializeRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';

export interface OfflineStatusBannerProps {
  readonly onReconnect?: () => void;
}

export const OfflineStatusBanner: React.FC<OfflineStatusBannerProps> = ({ onReconnect }) => {
  const t = useTranslator();
  const connectionStatus = useStore(workspaceConnectionStatusStore);
  const composerRoot = useStore($composerQueueRoot);

  const parkedMessagesCount = useMemo(() => {
    let count = 0;
    for (const queue of Object.values(composerRoot.queuesByScope)) {
      if (queue.parkReason !== null) {
        count += queue.entries.length;
      }
    }
    return count;
  }, [composerRoot]);

  const handleReconnect = () => {
    if (onReconnect) {
      onReconnect();
      return;
    }

    const client = getRendererGatewayClient();
    if (client) {
      void client.connect().catch((error: unknown) => {
        console.warn('[OfflineStatusBanner] Reconnect attempt failed:', error);
      });
      return;
    }

    void initializeRendererGatewayClient().catch((error: unknown) => {
      console.warn('[OfflineStatusBanner] Failed to initialize and connect gateway:', error);
    });
  };

  if (connectionStatus === 'connected') {
    return null;
  }

  const isReconnecting = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';
  const title = t('offline.bannerTitle' as MessageKey);
  const description = t('offline.bannerDesc' as MessageKey, { count: parkedMessagesCount });
  const retryLabel = t('offline.retry' as MessageKey);

  return (
    <aside
      className="fixed top-14 right-4 z-50 flex items-center gap-2 px-3 py-1.5 bg-zv-overlay/80 backdrop-blur-sm rounded-md border border-zv-line text-zv-primary text-[10.5px] shadow-sm transition-transform duration-300 ease-out"
      role="status"
      aria-live="polite"
      data-testid="offline-status-banner"
    >
      <div className="flex items-center gap-2 min-w-0">
        {isReconnecting ? (
          <IconLoader2 size={13} className="text-zv-accent animate-spin shrink-0" aria-hidden="true" />
        ) : (
          <IconWifiOff size={13} className="text-zv-accent shrink-0" aria-hidden="true" />
        )}
        <div className="flex items-center gap-1.5 truncate">
          <span className="font-semibold text-zv-primary">
            {title || (isReconnecting ? 'Reconnecting...' : 'Disconnected')}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleReconnect}
        disabled={isReconnecting}
        className="px-1.5 py-0.5 rounded bg-zv-raised hover:bg-zv-hover text-zv-primary border border-zv-line flex items-center gap-1 font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 text-[10.5px]"
        data-testid="offline-reconnect-button"
      >
        <IconRefresh size={11} className={isReconnecting ? 'animate-spin' : ''} aria-hidden="true" />
        <span>{retryLabel || 'Retry'}</span>
      </button>
    </aside>
  );
};
