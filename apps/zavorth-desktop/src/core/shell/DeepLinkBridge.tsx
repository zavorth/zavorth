/**
 * Routes `zavorth://` links that the main process parsed.
 *
 * The bridge does not invent a router: settings go through the existing
 * settings bus and the other kinds are the surfaces the shell already owns.
 * It also tells the main process that a listener exists, so a link that
 * arrived during startup is flushed instead of lost.
 */

import React, { useEffect } from 'react';

import { APP_LIFECYCLE_IPC_CHANNELS } from '../../../electron/bridge/AppLifecycleIpc.js';
import type { DeepLinkTarget } from '../../../electron/deep-link.js';
import { requestMcpInstallFromDeepLink } from '@/core/marketplace/mcpDeepLink';
import { openSettings, parseDesktopSettingsTab } from '@/core/settings/SettingsBus';
import { openSurface } from '@/core/shell/SurfaceBus';

export function routeDeepLink(target: DeepLinkTarget): void {
  if (target.kind === 'settings') {
    const tab = target.name ? parseDesktopSettingsTab(target.name) : null;
    openSettings(tab ?? undefined);
    return;
  }

  if (target.kind === 'mcp-install') {
    requestMcpInstallFromDeepLink(target.params);
    return;
  }

  openSurface(target.kind);
}

export const DeepLinkBridge: React.FC = () => {
  useEffect(() => {
    const api = window.zavorthDesktop;
    if (!api?.ipcOn) return;

    const unsubscribe = api.ipcOn(APP_LIFECYCLE_IPC_CHANNELS.DEEP_LINK, (payload) => {
      if (!payload || typeof payload !== 'object') return;
      routeDeepLink(payload as DeepLinkTarget);
    });

    void api.ipcSend(APP_LIFECYCLE_IPC_CHANNELS.DEEP_LINK_READY);

    return unsubscribe;
  }, []);

  return null;
};
