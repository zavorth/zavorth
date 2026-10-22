/**
 * Scan-based dynamic loader for channel gateway modules (plugin-first).
 *
 * Walks the channel plugin directory, imports every per-channel register module
 * (transports/<name>/registerChannelGateway.{ts,js}) and the simple-family
 * aggregator (transports/simple/registerChannelGateways.{ts,js}).
 *
 * Isolation safeguard: a module that fails to load (missing dependency,
 * syntax error, deleted folder) is caught, logged as a diagnostic, and the
 * remaining channels continue loading. The bootstrap never fails because of
 * a single broken channel, and deleting a transport folder simply removes it
 * from the next scan — zero compile-time coupling anywhere in the repository.
 */

import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { logger } from '../../../../logger.js';
import { getChannelPluginRegistry } from './ChannelPluginRegistry.js';

// This module builds to CommonJS; __dirname is available at runtime.
const GATEWAY_DIR: string = __dirname;
const PLUGINS_DIR = join(GATEWAY_DIR, '..', 'plugins');

const REGISTER_FILENAMES = [
  'registerChannelGateway',
  'registerChannelGateways',
] as const;

let loadedOnce = false;
/** Plugin folders whose register module already ran in this process. */
const loadedFolders = new Set<string>();

function resolveRegisterModule(dir: string): string | null {
  for (const base of REGISTER_FILENAMES) {
    const tsCandidate = join(dir, `${base}.ts`);
    if (existsSync(tsCandidate)) return tsCandidate;
    const jsCandidate = join(dir, `${base}.js`);
    if (existsSync(jsCandidate)) return jsCandidate;
  }
  return null;
}

function listPluginFolders(): string[] {
  try {
    return readdirSync(PLUGINS_DIR, { withFileTypes: true })
      .filter((entry: { isDirectory(): boolean; name: string }) => entry.isDirectory())
      .map((entry: { isDirectory(): boolean; name: string }) => entry.name);
  } catch (error: unknown) {
    logger.warn('[ChannelGatewayModules] plugins directory unreadable; no channel modules loaded.', error);
    return [];
  }
}

export async function loadChannelGatewayModules(options: { force?: boolean } = {}): Promise<void> {
  if (loadedOnce && !options.force) return;
  loadedOnce = true;
  let scanned = 0;
  let loaded = 0;
  let failed = 0;
  let entries: Array<{ isDirectory(): boolean; name: string }> = [];
  try {
    entries = readdirSync(PLUGINS_DIR, { withFileTypes: true }) as unknown as Array<{ isDirectory(): boolean; name: string }>;
  } catch (error: unknown) {
    logger.warn('[ChannelGatewayModules] plugins directory unreadable; no channel modules loaded.', error);
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    scanned += 1;
    const moduleFile = resolveRegisterModule(join(PLUGINS_DIR, entry.name));
    if (!moduleFile) continue;
    try {
      await import(pathToFileURL(moduleFile).href);
      loaded += 1;
      loadedFolders.add(entry.name);
    } catch (error: unknown) {
      failed += 1;
      logger.warn(
        `[ChannelGatewayModules] channel module "${entry.name}" failed to load; continuing bootstrap without it.`,
        error,
      );
    }
  }
  logger.info(
    `[ChannelGatewayModules] scan complete: ${scanned} channel plugin folders, ${loaded} modules loaded, ${failed} failed (isolated).`,
  );
}

export function isChannelGatewayModuleLoadingRequired(): boolean {
  return !loadedOnce;
}

/**
 * Resolve the register module that declares a plugin id (P8/S4 hot-swap).
 * Fast path: the plugin folder named after the id (nine channel packages).
 * Generic path: the unique folder whose register file declares
 * `id: "<id>"` in its manifest literal (the simple-family aggregator hosts
 * twenty ids in one file). Deterministic, no execution — file text only.
 */
export function resolveChannelRegisterModuleById(id: string, pluginsDir: string = PLUGINS_DIR): string | null {
  const normalized = String(id || '').trim().toLowerCase();
  if (!normalized) return null;
  const own = resolveRegisterModule(join(pluginsDir, normalized));
  if (own) return own;
  for (const folder of listPluginFoldersSafe(pluginsDir)) {
    const moduleFile = resolveRegisterModule(join(pluginsDir, folder));
    if (!moduleFile) continue;
    try {
      const text = readFileSync(moduleFile, 'utf8');
      if (text.includes(`id: "${normalized}"`) || text.includes(`id: "${id}"`)) {
        return moduleFile;
      }
    } catch {
      // unreadable register file — not the one, keep scanning (isolated)
    }
  }
  return null;
}

function listPluginFoldersSafe(pluginsDir: string): string[] {
  try {
    return readdirSync(pluginsDir, { withFileTypes: true })
      .filter((entry: { isDirectory(): boolean; name: string }) => entry.isDirectory())
      .map((entry: { isDirectory(): boolean; name: string }) => entry.name);
  } catch (error: unknown) {
    logger.warn('[ChannelGatewayModules] plugins directory unreadable for per-id resolution.', error);
    return [];
  }
}

/**
 * Import register modules until the plugin id is registered (P8/S4 hot-swap
 * "ligar"): the boot scan loads every folder once; this loads only what the
 * process has not loaded yet, stopping the moment the id appears. Isolated
 * per folder — one broken module never blocks the others.
 */
export async function loadChannelGatewayModuleUntilRegistered(id: string): Promise<boolean> {
  const registry = getChannelPluginRegistry();
  if (registry.resolveChannelPlugin(id)) return true;
  for (const folder of listPluginFolders()) {
    if (loadedFolders.has(folder)) continue;
    const moduleFile = resolveRegisterModule(join(PLUGINS_DIR, folder));
    if (!moduleFile) continue;
    try {
      await import(pathToFileURL(moduleFile).href);
      loadedFolders.add(folder);
    } catch (error: unknown) {
      logger.warn(`[ChannelGatewayModules] channel module "${folder}" failed to load during hot enable.`, error);
      continue;
    }
    if (registry.resolveChannelPlugin(id)) return true;
  }
  return registry.resolveChannelPlugin(id) !== null;
}

/**
 * Re-import a plugin's register module with a cache-busting query (P8/S4
 * hot-swap "recarregar"): the URL differs, so the ESM loader re-executes the
 * file and the re-declared plugins REPLACE their previous registrations
 * inside the caller's hot-swap session. Returns the loaded module URL, or
 * null when no register module declares the id.
 */
export async function reloadChannelGatewayModuleFor(id: string): Promise<string | null> {
  const moduleFile = resolveChannelRegisterModuleById(id);
  if (!moduleFile) return null;
  const bust = `hotswap-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const url = `${pathToFileURL(moduleFile).href}?${bust}`;
  await import(url);
  return url;
}
