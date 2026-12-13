import React from 'react';
import { IconPuzzle } from '@tabler/icons-react';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { PluginIframeHost } from '@/presentation/components/PluginIframeHost';
import {
  IPC_CHANNELS,
  type DiscoveredDesktopPlugin,
} from '@/core/contracts/IpcContracts';
import {
  openPluginTab,
  registerPluginSlot,
  registerPluginTab,
} from '@/core/plugins/PluginSlotRegistry';
import { registerDesktopSurface } from '@/core/plugins/DesktopSurfaceRegistry';
import { desktopPluginKernel } from '@/core/plugins/DesktopPluginKernel';
import { isPluginDisabledInProfile } from '@/core/plugins/DesktopPluginProfileStore';
import {
  registerBackendKernelTransport,
  type BackendKernelSnapshot,
} from '@/core/plugins/BackendKernelSyncBridge';
import { rendererLogger } from '@/core/logging/rendererLogger.js';

const mountedExternalPluginIds = new Set<string>();

/**
 * Unloads all currently mounted external runtime desktop plugins cleanly,
 * preserving built-in core surface plugins registered on `desktopPluginKernel`.
 */
export function unloadDesktopRuntimePlugins(): void {
  for (const id of Array.from(mountedExternalPluginIds)) {
    desktopPluginKernel.unregister(id);
    mountedExternalPluginIds.delete(id);
  }
}

/**
 * Mounts an array of discovered desktop plugins into DesktopPluginKernel (per-plugin fibers).
 * Each plugin can be individually enabled, disabled, or hot-reloaded without disturbing siblings.
 * Tabs are registered both as overlay `PluginTab`s and as first-class `DesktopSurface`s (`plugin:<tabId>`).
 */
export function mountDiscoveredDesktopPlugins(
  plugins: readonly DiscoveredDesktopPlugin[],
): () => void {
  unloadDesktopRuntimePlugins();

  for (const plugin of plugins) {
    const firstTabId = plugin.tabs[0]?.id ?? null;
    mountedExternalPluginIds.add(plugin.id);

    desktopPluginKernel.register({
      id: plugin.id,
      name: plugin.name,
      version: plugin.version,
      description: plugin.description,
      enabledByDefault: !isPluginDisabledInProfile(plugin.id),
      apply: (ctx) => {
        for (const tab of plugin.tabs) {
          const renderTabBody = () =>
            tab.htmlContent ? (
              <PluginIframeHost
                pluginId={plugin.id}
                tabId={tab.id}
                title={tab.title}
                htmlContent={tab.htmlContent}
                permissions={plugin.permissions}
              />
            ) : (
              <div className="p-6 text-[12.5px] text-zv-secondary">
                <div className="font-semibold text-zv-primary">{tab.title}</div>
                <p className="mt-1 text-zv-muted">{plugin.description}</p>
              </div>
            );

          ctx.effect(
            registerPluginTab({
              id: tab.id,
              pluginId: plugin.id,
              title: tab.title,
              description: plugin.description,
              order: tab.order,
              render: renderTabBody,
            }),
          );

          ctx.effect(
            registerDesktopSurface({
              id: `plugin:${tab.id}`,
              pluginId: plugin.id,
              title: tab.title,
              order: tab.order,
              render: renderTabBody,
            }),
          );
        }

        for (const slot of plugin.slots) {
          ctx.effect(
            registerPluginSlot({
              id: slot.id,
              pluginId: plugin.id,
              slot: slot.slot,
              order: slot.order,
              render: () => (
                <button
                  type="button"
                  data-testid={`plugin-slot-entry-${slot.id}`}
                  onClick={() => {
                    if (firstTabId) {
                      openPluginTab(firstTabId);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-zv-line bg-zv-raised/70 hover:bg-zv-hover text-[11px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                  title={plugin.description || slot.label}
                >
                  <IconPuzzle size={11.5} className="text-zv-accent shrink-0" />
                  <span className="truncate max-w-[120px]">{slot.label}</span>
                </button>
              ),
            }),
          );
        }
      },
    });
  }

  return () => {
    unloadDesktopRuntimePlugins();
  };
}

let defaultBackendTransportRegistered = false;

export function ensureDefaultBackendKernelTransport(): void {
  if (defaultBackendTransportRegistered || !desktopBridge.isElectron) {
    return;
  }
  defaultBackendTransportRegistered = true;
  registerBackendKernelTransport({
    getSnapshot: () =>
      desktopBridge.sendIpc<BackendKernelSnapshot>(IPC_CHANNELS.BACKEND_KERNEL_SNAPSHOT),
    togglePlugin: (pluginId, enabled) =>
      desktopBridge.sendIpc<BackendKernelSnapshot>(IPC_CHANNELS.BACKEND_KERNEL_TOGGLE, {
        pluginId,
        enabled,
      }),
    reloadPlugin: (pluginId) =>
      desktopBridge.sendIpc<BackendKernelSnapshot>(IPC_CHANNELS.BACKEND_KERNEL_RELOAD, {
        pluginId,
      }),
  });
}

/**
 * Discovers and mounts runtime desktop plugins from disk via Electron IPC.
 */
export async function loadDesktopRuntimePlugins(): Promise<readonly DiscoveredDesktopPlugin[]> {
  if (!desktopBridge.isElectron) {
    return [];
  }
  ensureDefaultBackendKernelTransport();
  try {
    const discovered = await desktopBridge.sendIpc<readonly DiscoveredDesktopPlugin[]>(
      IPC_CHANNELS.DESKTOP_PLUGINS_LIST,
    );
    if (!Array.isArray(discovered)) {
      return [];
    }
    mountDiscoveredDesktopPlugins(discovered);
    return discovered;
  } catch (err) {
    rendererLogger.warn('[DesktopPluginRuntimeLoader] Failed to discover desktop plugins:', err);
    return [];
  }
}
