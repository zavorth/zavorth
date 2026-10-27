/**
 * Scan-based dynamic loader for channel plugin registrars.
 *
 * Walks the plugins directory, imports every per-channel register module
 * (plugins/<name>/registerChannelGateway.{ts,js}) and the simple-family
 * aggregator (plugins/simple/registerChannelGateways.{ts,js}).
 *
 * Isolation safeguard: a module that fails to load (missing dependency,
 * syntax error, deleted folder) is caught, logged as a diagnostic, and the
 * remaining channels continue loading. The bootstrap never fails because of
 * a single broken channel, and deleting a plugin folder simply removes it
 * from the next scan — zero compile-time coupling anywhere in the repository.
 */

import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { logger } from '../../../../logger.js';

// This module runs under CommonJS in the jest runtime; __dirname is available.
const GATEWAY_DIR: string = __dirname;
const PLUGINS_DIR = join(GATEWAY_DIR, '..', 'plugins');

const REGISTER_FILENAMES = [
  'registerChannelGateway',
  'registerChannelGateways',
] as const;

let loadedOnce = false;

function resolveRegisterModule(dir: string): string | null {
  for (const base of REGISTER_FILENAMES) {
    const tsCandidate = join(dir, `${base}.ts`);
    if (existsSync(tsCandidate)) return tsCandidate;
    const jsCandidate = join(dir, `${base}.js`);
    if (existsSync(jsCandidate)) return jsCandidate;
  }
  return null;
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
    } catch (error: unknown) {
      failed += 1;
      logger.warn(
        `[ChannelGatewayModules] channel module "${entry.name}" failed to load; continuing bootstrap without it.`,
        error,
        (error as { stack?: string })?.stack ?? '',
      );
    }
  }
  logger.info(
    `[ChannelGatewayModules] scan complete: ${scanned} transport folders, ${loaded} modules loaded, ${failed} failed (isolated).`,
  );
}

export function isChannelGatewayModuleLoadingRequired(): boolean {
  return !loadedOnce;
}

export async function loadChannelGatewayModuleUntilRegistered(id: string): Promise<boolean> {
  const dir = join(PLUGINS_DIR, id);
  const moduleFile = resolveRegisterModule(dir);
  if (!moduleFile) return false;
  try {
    await import(pathToFileURL(moduleFile).href);
    return true;
  } catch (error: unknown) {
    logger.warn(`[ChannelGatewayModules] Failed to load module for channel "${id}"`, error);
    return false;
  }
}

export async function reloadChannelGatewayModuleFor(id: string): Promise<string | null> {
  const dir = join(PLUGINS_DIR, id);
  const moduleFile = resolveRegisterModule(dir);
  if (!moduleFile) return null;
  try {
    const url = `${pathToFileURL(moduleFile).href}?t=${Date.now()}`;
    await import(url);
    return url;
  } catch (error: unknown) {
    logger.warn(`[ChannelGatewayModules] Failed to reload module for channel "${id}"`, error);
    return null;
  }
}
