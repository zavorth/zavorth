/**
 * Scan-based dynamic loader for channel plugins and registrars.
 *
 * Scans both:
 * 1. Evolution 1 folder plugins: src/domain/channels/plugins/<name>/ (manifest.ts + index.ts)
 * 2. Legacy registrars: src/domain/channels/infrastructure/plugins/<name>/ (registerChannelGateway.{ts,js})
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
import {
  getChannelPluginAutoDiscoveryService,
} from '../../application/plugins/ChannelPluginAutoDiscoveryService.js';

// This module runs under CommonJS and ESM; __dirname resolution:
const GATEWAY_DIR: string = typeof __dirname !== 'undefined'
  ? __dirname
  : join(process.cwd(), 'src', 'domain', 'channels', 'infrastructure', 'gateway');

const LEGACY_PLUGINS_DIR = join(GATEWAY_DIR, '..', 'plugins');
const FOLDER_PLUGINS_DIR = join(GATEWAY_DIR, '..', '..', 'plugins');

const REGISTER_FILENAMES = [
  'registerChannelGateway',
  'registerChannelGateways',
] as const;

/**
 * Static fallbacks for the legacy registrars, used when the filesystem scan
 * cannot find them — notably inside the standalone bundle, where __dirname is
 * the bundle directory and no plugin folders exist on disk. Literal dynamic
 * imports let the bundler include every registrar in the standalone bundle.
 */
const BUNDLED_LEGACY_REGISTRARS: Readonly<Record<string, () => Promise<unknown>>> = {
  telegram: () => import('../plugins/telegram/registerChannelGateway.js'),
  discord: () => import('../plugins/discord/registerChannelGateway.js'),
  whatsapp: () => import('../plugins/whatsapp/registerChannelGateway.js'),
  instagram: () => import('../plugins/instagram/registerChannelGateway.js'),
  slack: () => import('../plugins/slack/registerChannelGateway.js'),
  signal: () => import('../plugins/signal/registerChannelGateway.js'),
  imessage: () => import('../plugins/imessage/registerChannelGateway.js'),
  teams: () => import('../plugins/teams/registerChannelGateway.js'),
  email: () => import('../plugins/email/registerChannelGateway.js'),
  twilio: () => import('../plugins/twilio/registerChannelGateway.js'),
  x: () => import('../plugins/x/registerChannelGateway.js'),
  a2a: () => import('../plugins/a2a/registerChannelGateway.js'),
};

async function loadBundledLegacyRegistrar(id: string): Promise<boolean> {
  const loader = BUNDLED_LEGACY_REGISTRARS[id];
  if (!loader) return false;
  try {
    await loader();
    return true;
  } catch (error: unknown) {
    logger.warn(`[ChannelGatewayModules] Failed to load bundled legacy registrar for channel "${id}"`, error);
    return false;
  }
}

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

export async function loadChannelGatewayModules(
  options: { force?: boolean; onlyIds?: readonly string[] } = {},
): Promise<void> {
  if (options.onlyIds && options.onlyIds.length > 0) {
    for (const id of options.onlyIds) {
      const trimmed = String(id || '').trim();
      if (trimmed) {
        await loadChannelGatewayModuleUntilRegistered(trimmed);
      }
    }
    return;
  }

  if (loadedOnce && !options.force) return;
  loadedOnce = true;

  const discoveryService = getChannelPluginAutoDiscoveryService();
  await discoveryService.discoverAll({ force: options.force });

  // Standalone bundle: no plugin folders exist on disk for the scan, so load
  // the statically bundled legacy registrars instead.
  if (!existsSync(LEGACY_PLUGINS_DIR)) {
    for (const id of Object.keys(BUNDLED_LEGACY_REGISTRARS)) {
      await loadBundledLegacyRegistrar(id);
    }
  }
}

export function isChannelGatewayModuleLoadingRequired(): boolean {
  return !loadedOnce;
}

export async function loadChannelGatewayModuleUntilRegistered(id: string): Promise<boolean> {
  // Check folder plugins first
  const folderChannelDir = join(FOLDER_PLUGINS_DIR, id);
  if (existsSync(folderChannelDir)) {
    try {
      const discoveryService = getChannelPluginAutoDiscoveryService();
      const plugin = await discoveryService.loadFolderPlugin(folderChannelDir);
      return plugin !== null;
    } catch (error: unknown) {
      logger.warn(`[ChannelGatewayModules] Failed to load folder plugin for channel "${id}"`, error);
      return false;
    }
  }

  // Fall back to legacy plugins directory
  const legacyDir = join(LEGACY_PLUGINS_DIR, id);
  const moduleFile = resolveRegisterModule(legacyDir);
  if (!moduleFile) return loadBundledLegacyRegistrar(id);
  try {
    await import(pathToFileURL(moduleFile).href);
    return true;
  } catch (error: unknown) {
    logger.warn(`[ChannelGatewayModules] Failed to load module for channel "${id}"`, error);
    return false;
  }
}

export async function reloadChannelGatewayModuleFor(id: string): Promise<string | null> {
  // Check folder plugins first
  const folderChannelDir = join(FOLDER_PLUGINS_DIR, id);
  if (existsSync(folderChannelDir)) {
    try {
      const discoveryService = getChannelPluginAutoDiscoveryService();
      const reloaded = await discoveryService.reloadPlugin(id);
      if (reloaded) {
        return `${pathToFileURL(join(folderChannelDir, 'manifest.ts')).href}?t=${Date.now()}`;
      }
      return null;
    } catch (error: unknown) {
      logger.warn(`[ChannelGatewayModules] Failed to reload folder plugin for channel "${id}"`, error);
      return null;
    }
  }

  // Fall back to legacy plugins directory
  const legacyDir = join(LEGACY_PLUGINS_DIR, id);
  const moduleFile = resolveRegisterModule(legacyDir);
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
