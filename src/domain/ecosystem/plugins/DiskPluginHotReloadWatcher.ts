import fs from 'node:fs';
import path from 'node:path';
import type { ZavorthPluginKernel } from './ZavorthPluginKernel.js';
import { reloadDiskPluginFromDiskAsync } from './BackendPluginModuleRunner.js';
import { logger } from '../../../logger.js';

export interface BackendPluginWatchOptions {
  readonly debounceMs?: number;
  readonly onReloaded?: (pluginDir: string, kernelId: string) => void;
  readonly onError?: (pluginDir: string, error: unknown) => void;
}

function resolvePluginDirFromChangedPath(
  rootDir: string,
  changedRelPath: string,
): string | null {
  const firstSegment = changedRelPath.split(/[\\/]+/).filter(Boolean)[0];
  if (!firstSegment || firstSegment.startsWith('.')) {
    return null;
  }
  const candidate = path.resolve(rootDir, firstSegment);
  if (!candidate.startsWith(`${path.resolve(rootDir)}${path.sep}`)) {
    return null;
  }
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) {
    return null;
  }
  return candidate;
}

/**
 * Watches backend plugin directories (`plugins/`, `~/.zavorth/plugins/`) and automatically
 * hot-reloads modified plugins in ZavorthPluginKernel when `zavorth.plugin.json` or `index.mjs` changes.
 */
export function watchBackendPluginsDirectory(
  searchRoots: readonly string[],
  kernel: ZavorthPluginKernel,
  options: BackendPluginWatchOptions = {},
): () => void {
  const debounceMs = options.debounceMs ?? 120;
  const watchers: fs.FSWatcher[] = [];
  const pendingTimers = new Map<string, NodeJS.Timeout>();

  const schedulePluginReload = (pluginDir: string) => {
    const existing = pendingTimers.get(pluginDir);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      pendingTimers.delete(pluginDir);
      void reloadDiskPluginFromDiskAsync(pluginDir, kernel)
        .then((res) => {
          if (res.ok) {
            options.onReloaded?.(pluginDir, res.kernelId);
          }
        })
        .catch((err: unknown) => {
          options.onError?.(pluginDir, err);
        });
    }, debounceMs);
    pendingTimers.set(pluginDir, timer);
  };

  for (const rootDir of searchRoots) {
    if (!rootDir || !fs.existsSync(rootDir)) continue;
    try {
      const watcher = fs.watch(
        rootDir,
        // Recursive watching covers plugin files on every supported platform:
        // Linux, AIX and IBMi gained it in Node 19.1, and the suite runs on
        // Node 24. A non-recursive root watcher never sees index.mjs edits
        // inside a plugin subdirectory on Linux.
        { recursive: true },
        (_eventType, filename) => {
          if (!filename) return;
          const pluginDir = resolvePluginDirFromChangedPath(rootDir, String(filename));
          if (pluginDir) {
            schedulePluginReload(pluginDir);
          }
        },
      );
      watcher.on('error', () => {
        // Isolate OS watcher errors.
      });
      watchers.push(watcher);
    } catch (error) { logger.debug('Directory may not support watching; skip gracefully.', error); }
  }

  return () => {
    for (const timer of pendingTimers.values()) {
      clearTimeout(timer);
    }
    pendingTimers.clear();
    for (const watcher of watchers) {
      try {
        watcher.close();
      } catch (error) { logger.debug('Ignore close errors.', error); }
    }
  };
}
