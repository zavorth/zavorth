import React, { useEffect, useMemo, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { useToast } from '@zavorth/ui';
import {
  activeThemeModStore,
  customThemeStore,
} from '@/core/theme/CustomThemeBus';
import {
  activeSessionIdStore,
  activeWorkspaceStore,
  dispatchPromptToAgent,
  sessionsStore,
} from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import {
  handlePluginRpcRequest,
  injectPluginSdkIntoHtml,
  isPluginSdkRpcRequest,
  type PluginSdkHostAdapters,
  type PluginSdkThemeSnapshot,
} from '@/core/plugins/PluginSdkRpcBridge';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export interface PluginIframeHostProps {
  readonly pluginId: string;
  readonly tabId: string;
  readonly title: string;
  readonly htmlContent: string;
  readonly permissions?: readonly string[];
}

const PLUGIN_STORAGE_PREFIX = 'zavorth.plugin.kv.v1.';

function buildThemeSnapshot(): PluginSdkThemeSnapshot {
  const custom = customThemeStore.get();
  const mod = activeThemeModStore.get();
  return {
    mode: custom.mode === 'light' ? 'light' : 'dark',
    background: custom.background,
    foreground: custom.foreground,
    accent: custom.accent,
    modId: mod?.id ?? null,
  };
}

export const PluginIframeHost: React.FC<PluginIframeHostProps> = ({
  pluginId,
  tabId,
  title,
  htmlContent,
  permissions = [],
}) => {
  const toast = useToast();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const customTheme = useStore(customThemeStore);
  const activeMod = useStore(activeThemeModStore);

  const srcDoc = useMemo(() => injectPluginSdkIntoHtml(htmlContent), [htmlContent]);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: 'zavorth:plugin:theme-changed',
        theme: buildThemeSnapshot(),
      },
      '*',
    );
  }, [customTheme, activeMod]);

  useEffect(() => {
    const hostAdapters: PluginSdkHostAdapters = {
      getTheme: buildThemeSnapshot,
      getSession: () => {
        const activeId = activeSessionIdStore.get();
        if (!activeId) return null;
        const found = sessionsStore.get().find((s) => s.id === activeId);
        return {
          sessionId: activeId,
          title: found?.title ?? 'Session',
          messageCount: found?.messages.length ?? 0,
        };
      },
      getWorkspace: () => {
        const ws = activeWorkspaceStore.get();
        if (!ws) return null;
        return {
          id: ws.id,
          name: ws.name,
          path: ws.path ?? null,
        };
      },
      sendPrompt: (prompt: string) => dispatchPromptToAgent(prompt),
      openSurface: (surfaceId: string) => openSurface(surfaceId),
      showToast: (message: string, variant = 'info') => {
        if (variant === 'success') toast.success(message);
        else if (variant === 'error') toast.error(message);
        else toast.info(message);
      },
      storageGet: (pid: string, key: string) => {
        try {
          const raw = localStorage.getItem(`${PLUGIN_STORAGE_PREFIX}${pid}:${key}`);
          return raw ? (JSON.parse(raw) as unknown) : null;
        } catch {
          return null;
        }
      },
      storageSet: (pid: string, key: string, value: unknown) => {
        try {
          localStorage.setItem(`${PLUGIN_STORAGE_PREFIX}${pid}:${key}`, JSON.stringify(value));
        } catch (error) { rendererLogger.debug('Ignore storage errors.', error); }
      },
    };

    const handleMessage = (event: MessageEvent): void => {
      const targetWindow = iframeRef.current?.contentWindow;
      if (!targetWindow || event.source !== targetWindow) {
        return;
      }
      if (!isPluginSdkRpcRequest(event.data)) {
        return;
      }
      void handlePluginRpcRequest(pluginId, permissions, event.data, hostAdapters).then(
        (response) => {
          targetWindow.postMessage(response, '*');
        },
      );
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [pluginId, permissions, toast]);

  return (
    <iframe
      ref={iframeRef}
      title={title}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      className="w-full h-full border-0 bg-zv-canvas"
      data-testid={`plugin-tab-iframe-${tabId}`}
    />
  );
};
