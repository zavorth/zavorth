/**
 * Scan-based dynamic loader for channel gateway modules (plugin-first).
 *
 * Walks the transports directory, imports every per-channel register module
 * (transports/<name>/registerChannelGateway.{ts,js}) and the simple-family
 * aggregator (transports/simple/registerChannelGateways.{ts,js}).
 *
 * Isolation safeguard: a module that fails to load (missing dependency,
 * syntax error, deleted folder) is caught, logged as a diagnostic, and the
 * remaining channels continue loading. The bootstrap never fails because of
 * a single broken channel, and deleting a transport folder simply removes it
 * from the next scan — zero compile-time coupling anywhere in the repository.
 */

import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { logger } from '../../../../logger.js';

// This module builds to CommonJS; __dirname is available at runtime.
const GATEWAY_DIR: string = __dirname;
const TRANSPORTS_DIR = join(GATEWAY_DIR, '..', 'transports');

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
    entries = readdirSync(TRANSPORTS_DIR, { withFileTypes: true }) as unknown as Array<{ isDirectory(): boolean; name: string }>;
  } catch (error: unknown) {
    logger.warn('[ChannelGatewayModules] transports directory unreadable; no channel modules loaded.', error);
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    scanned += 1;
    const moduleFile = resolveRegisterModule(join(TRANSPORTS_DIR, entry.name));
    if (!moduleFile) continue;
    try {
      await import(pathToFileURL(moduleFile).href);
      loaded += 1;
    } catch (error: unknown) {
      failed += 1;
      logger.warn(
        `[ChannelGatewayModules] channel module "${entry.name}" failed to load; continuing bootstrap without it.`,
        error,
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
