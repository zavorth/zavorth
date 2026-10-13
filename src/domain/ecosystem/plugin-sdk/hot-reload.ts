/**
 * Zavorth Plugin SDK - Hot Reload Controller.
 * Monitors plugin source directories and triggers live hot-reloads in PluginSdkRegistry without agent restarts.
 * Strictly typed (Zero any) and EN-First.
 */

import { createHash } from 'node:crypto';
import { logger } from '../../../logger.js';
import { PluginHotReloadService, type PluginHotReloadWatchHandle } from "../../../domain/ecosystem/infrastructure/plugins/PluginHotReloadService.js";
import { PluginSdkRegistry } from './registry.js';
import type { ZavorthPlugin } from './types.js';

export interface WatchPluginOptions {
  pluginId: string;
  pluginDir: string;
  /**
   * Builds the replacement plugin instance. Receives a deterministic cache-bust
   * token factories may append to dynamic imports (`?v=<token>`) so module
   * caches never serve a stale plugin build.
   */
  pluginFactory?: (change: { path: string; versionToken: string }) => Promise<ZavorthPlugin> | ZavorthPlugin;
  debounceMs?: number;
}

export class PluginHotReloadController {
  private readonly hotReloadService: PluginHotReloadService;
  private readonly registry: PluginSdkRegistry;
  private readonly activeWatches = new Map<string, PluginHotReloadWatchHandle>();

  constructor(
    hotReloadService: PluginHotReloadService = new PluginHotReloadService(),
    registry: PluginSdkRegistry = PluginSdkRegistry.getInstance(),
  ) {
    this.hotReloadService = hotReloadService;
    this.registry = registry;
  }

  /**
   * Starts a hot-reload watcher for a specific plugin directory.
   */
  public watchPlugin(options: WatchPluginOptions): PluginHotReloadWatchHandle {
    const { pluginId, pluginDir, pluginFactory, debounceMs } = options;

    if (this.activeWatches.has(pluginId)) {
      this.unwatchPlugin(pluginId);
    }

    logger.info(`[PluginHotReload] Starting hot-reload watcher for plugin "${pluginId}" at "${pluginDir}".`);

    const handle = this.hotReloadService.watch({
      pluginPath: pluginDir,
      root: pluginDir,
      debounceMs: debounceMs || 200,
      onChange: async (info) => {
        logger.info(`[PluginHotReload] Detected file modification in "${pluginId}": ${info.path}. Reloading...`);

        if (!pluginFactory) {
          logger.warn(`[PluginHotReload] No plugin factory for "${pluginId}"; keeping the current version.`);
          return;
        }

        try {
          const versionToken = createHash('sha256')
            .update(`${info.path}:${Date.now()}`)
            .digest('hex')
            .slice(0, 16);
          const reloadedPlugin = await pluginFactory({ path: info.path, versionToken });
          // The registry swaps atomically: the new version initializes first and
          // a failed init keeps the previous version active (surgical rollback).
          const record = await this.registry.registerAndInitialize(reloadedPlugin);
          if (record.status === 'active') {
            logger.info(`[PluginHotReload] Successfully hot-reloaded plugin "${pluginId}" (cache-bust ${versionToken}).`);
          } else {
            logger.error(
              `[PluginHotReload] Reload of "${pluginId}" failed; previous version stays active: ${record.error ?? 'unknown error'}`,
            );
          }
        } catch (err: unknown) {
          logger.error(`[PluginHotReload] Failed to hot-reload plugin "${pluginId}": ${err instanceof Error ? err.message : String(err)}`);
        }
      },
    });

    this.activeWatches.set(pluginId, handle);
    return handle;
  }

  /**
   * Stops hot-reload watcher for a plugin.
   */
  public unwatchPlugin(pluginId: string): boolean {
    const handle = this.activeWatches.get(pluginId);
    if (!handle) return false;

    handle.stop();
    this.activeWatches.delete(pluginId);
    logger.info(`[PluginHotReload] Stopped watching plugin "${pluginId}".`);
    return true;
  }

  public listWatchedPlugins(): string[] {
    return Array.from(this.activeWatches.keys());
  }

  public stopAll(): void {
    for (const handle of this.activeWatches.values()) {
      handle.stop();
    }
    this.activeWatches.clear();
  }
}
