import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { logger } from '../../../../logger.js';
import { registerDynamicPlatformKey } from '../../../../contracts/core/PlatformContract.js';
import {
  deriveChannelFeatureProfile,
  registerChannelFeatureProfile,
  unregisterChannelFeatureProfile,
  type ChannelFeatureProfile,
} from '../../domain/ChannelFeatureProfile.js';
import {
  parseChannelPluginManifest,
  type ChannelPluginManifest,
} from './ChannelPluginManifest.js';
import { defineChannelPlugin } from './defineChannelPlugin.js';
import type {
  ChannelPlugin,
  ChannelPluginCommandSurface,
  ChannelPluginHooks,
  ChannelPluginModule,
  ChannelPluginSurfaceDeclaration,
  ChannelRepairPolicy,
} from './ChannelPluginContract.js';
import { getChannelPluginRegistry } from '../../infrastructure/gateway/ChannelPluginRegistry.js';

export interface ChannelPluginDiscoveryResult {
  readonly scanned: number;
  readonly loaded: number;
  readonly failed: number;
  readonly discoveredChannels: string[];
  readonly errors: ReadonlyArray<{ channelId: string; error: string }>;
}

export interface ChannelPluginDiscoveryOptions {
  readonly pluginsDir?: string;
  readonly legacyPluginsDir?: string;
  readonly force?: boolean;
}

const MANIFEST_FILENAMES = ['manifest.ts', 'manifest.js'] as const;
const MODULE_FILENAMES = ['index.ts', 'index.js'] as const;
const REPAIR_POLICY_FILENAMES = ['repairPolicy.ts', 'repairPolicy.js'] as const;
const SURFACE_FILENAMES = ['surfaceDeclaration.ts', 'surfaceDeclaration.js'] as const;
const LEGACY_REGISTER_FILENAMES = ['registerChannelGateway.ts', 'registerChannelGateway.js', 'registerChannelGateways.ts', 'registerChannelGateways.js'] as const;

let discoveryExecuted = false;

function resolveFileInDirectory(dir: string, candidates: readonly string[]): string | null {
  for (const filename of candidates) {
    const candidatePath = join(dir, filename);
    if (existsSync(candidatePath)) {
      return candidatePath;
    }
  }
  return null;
}

export class ChannelPluginAutoDiscoveryService {
  private readonly pluginsDir: string;
  private readonly legacyPluginsDir: string;

  public constructor(options: ChannelPluginDiscoveryOptions = {}) {
    const currentDir = typeof __dirname !== 'undefined'
      ? __dirname
      : join(process.cwd(), 'src', 'domain', 'channels', 'application', 'plugins');

    this.pluginsDir = options.pluginsDir ?? join(currentDir, '..', '..', 'plugins');
    this.legacyPluginsDir = options.legacyPluginsDir ?? join(currentDir, '..', '..', 'infrastructure', 'plugins');
  }

  public async discoverAll(options: { force?: boolean } = {}): Promise<ChannelPluginDiscoveryResult> {
    if (discoveryExecuted && !options.force) {
      return {
        scanned: 0,
        loaded: 0,
        failed: 0,
        discoveredChannels: [],
        errors: [],
      };
    }
    discoveryExecuted = true;

    let scanned = 0;
    let loaded = 0;
    let failed = 0;
    const discoveredChannels: string[] = [];
    const errors: Array<{ channelId: string; error: string }> = [];

    // Scan folder plugins (src/domain/channels/plugins/<channel>/)
    if (existsSync(this.pluginsDir)) {
      try {
        const entries = readdirSync(this.pluginsDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          scanned += 1;
          const channelFolder = join(this.pluginsDir, entry.name);
          try {
            const plugin = await this.loadFolderPlugin(channelFolder);
            if (plugin) {
              loaded += 1;
              discoveredChannels.push(plugin.manifest.id);
            }
          } catch (err: unknown) {
            failed += 1;
            const message = err instanceof Error ? err.message : String(err);
            errors.push({ channelId: entry.name, error: message });
            logger.warn(
              `[ChannelPluginAutoDiscovery] Folder plugin "${entry.name}" failed to load; skipping without breaking runtime.`,
              err,
            );
          }
        }
      } catch (err: unknown) {
        logger.warn('[ChannelPluginAutoDiscovery] Error reading folder plugins directory', err);
      }
    }

    // Scan legacy plugins (src/domain/channels/infrastructure/plugins/<channel>/)
    if (existsSync(this.legacyPluginsDir)) {
      try {
        const entries = readdirSync(this.legacyPluginsDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          scanned += 1;
          const legacyFolder = join(this.legacyPluginsDir, entry.name);
          const legacyFile = resolveFileInDirectory(legacyFolder, LEGACY_REGISTER_FILENAMES);
          if (!legacyFile) continue;
          try {
            await import(pathToFileURL(legacyFile).href);
            loaded += 1;
            discoveredChannels.push(entry.name);
          } catch (err: unknown) {
            failed += 1;
            const message = err instanceof Error ? err.message : String(err);
            errors.push({ channelId: entry.name, error: message });
            logger.warn(
              `[ChannelPluginAutoDiscovery] Legacy channel plugin "${entry.name}" failed to load; skipping.`,
              err,
            );
          }
        }
      } catch (err: unknown) {
        logger.warn('[ChannelPluginAutoDiscovery] Error reading legacy plugins directory', err);
      }
    }

    logger.info(
      `[ChannelPluginAutoDiscovery] Scan complete: ${scanned} folders inspected, ${loaded} channels loaded, ${failed} failed (isolated).`,
    );

    return {
      scanned,
      loaded,
      failed,
      discoveredChannels,
      errors,
    };
  }

  /**
   * Imports a dynamic plugin module, retrying without the cache-busting query
   * when the active loader cannot resolve query-string specifiers. Cache
   * busting is an optimization for hot reload; it must never be the reason a
   * plugin fails to load.
   */
  private async importPluginModule(url: string): Promise<Record<string, any>> {
    try {
      return await import(url) as Record<string, any>;
    } catch (error) {
      const queryIndex = url.indexOf('?');
      if (queryIndex < 0) {
        throw error;
      }
      return await import(url.slice(0, queryIndex)) as Record<string, any>;
    }
  }

  public async loadFolderPlugin(folderPath: string, cacheBust = false): Promise<ChannelPlugin | null> {
    const manifestFile = resolveFileInDirectory(folderPath, MANIFEST_FILENAMES);
    if (!manifestFile) {
      return null;
    }

    const manifestUrl = cacheBust
      ? `${pathToFileURL(manifestFile).href}?t=${Date.now()}`
      : pathToFileURL(manifestFile).href;

    const manifestExports = await this.importPluginModule(manifestUrl);
    const rawManifest = manifestExports.manifest ?? manifestExports.default ?? manifestExports;
    const validatedManifest: ChannelPluginManifest = parseChannelPluginManifest(rawManifest);

    const moduleFile = resolveFileInDirectory(folderPath, MODULE_FILENAMES);
    if (!moduleFile) {
      throw new Error(`Channel folder "${validatedManifest.id}" has a manifest but is missing index.ts or index.js.`);
    }

    const moduleUrl = cacheBust
      ? `${pathToFileURL(moduleFile).href}?t=${Date.now()}`
      : pathToFileURL(moduleFile).href;

    const moduleExports = await this.importPluginModule(moduleUrl);
    const rawModule = (moduleExports.module ?? moduleExports.default ?? moduleExports) as ChannelPluginModule;

    // Optional companion files
    let repairPolicy: ChannelRepairPolicy | undefined = rawModule.repairPolicy ?? moduleExports.repairPolicy;
    if (!repairPolicy) {
      const repairFile = resolveFileInDirectory(folderPath, REPAIR_POLICY_FILENAMES);
      if (repairFile) {
        const repairUrl = cacheBust
          ? `${pathToFileURL(repairFile).href}?t=${Date.now()}`
          : pathToFileURL(repairFile).href;
        const repairExports = await this.importPluginModule(repairUrl);
        repairPolicy = repairExports.repairPolicy ?? repairExports.default;
      }
    }

    let surface: ChannelPluginSurfaceDeclaration | undefined =
      (validatedManifest.surface as ChannelPluginSurfaceDeclaration | undefined) ??
      (rawModule as unknown as { surface?: ChannelPluginSurfaceDeclaration }).surface ??
      moduleExports.surface;

    if (!surface) {
      const surfaceFile = resolveFileInDirectory(folderPath, SURFACE_FILENAMES);
      if (surfaceFile) {
        const surfaceUrl = cacheBust
          ? `${pathToFileURL(surfaceFile).href}?t=${Date.now()}`
          : pathToFileURL(surfaceFile).href;
        const surfaceExports = await this.importPluginModule(surfaceUrl);
        surface = surfaceExports.surfaceDeclaration ?? surfaceExports.surface ?? surfaceExports.default;
      }
    }

    const hooks: ChannelPluginHooks | undefined = moduleExports.hooks;
    const commandSurface: ChannelPluginCommandSurface | undefined = moduleExports.commandSurface;

    const normalizedModule: ChannelPluginModule = {
      ...rawModule,
      ...(repairPolicy ? { repairPolicy } : {}),
    };

    // Auto-derive and register feature profile
    const featureProfile: ChannelFeatureProfile = deriveChannelFeatureProfile(
      validatedManifest.capabilities,
      validatedManifest.features as Partial<ChannelFeatureProfile> | undefined,
    );
    registerChannelFeatureProfile(validatedManifest.id, featureProfile);

    // Register dynamic platform key
    registerDynamicPlatformKey(validatedManifest.id);

    // Assemble and register plugin
    const channelPlugin = defineChannelPlugin({
      manifest: validatedManifest,
      module: normalizedModule,
      ...(surface ? { surface } : {}),
      ...(hooks ? { hooks } : {}),
      ...(commandSurface ? { commandSurface } : {}),
      ...(moduleExports.capabilityProbe ? { capabilityProbe: moduleExports.capabilityProbe } : {}),
    });

    const registry = getChannelPluginRegistry();
    const existing = registry.resolveChannelPlugin(validatedManifest.id);
    if (existing) {
      if (cacheBust) {
        // Safe hot-swap replace in session
        const session = registry.beginHotSwapSession();
        try {
          registry.registerChannelPlugin(channelPlugin);
          session.commit();
        } catch (err: unknown) {
          session.rollback();
          throw err;
        }
      }
    } else {
      registry.registerChannelPlugin(channelPlugin);
    }

    return channelPlugin;
  }

  public async reloadPlugin(channelId: string): Promise<ChannelPlugin | null> {
    const channelFolder = join(this.pluginsDir, channelId);
    if (!existsSync(channelFolder)) {
      return null;
    }
    return this.loadFolderPlugin(channelFolder, true);
  }

  public unloadPlugin(channelId: string): void {
    const normalized = channelId.trim().toLowerCase();
    unregisterChannelFeatureProfile(normalized);
  }
}

let singletonDiscoveryService: ChannelPluginAutoDiscoveryService | null = null;

export function getChannelPluginAutoDiscoveryService(): ChannelPluginAutoDiscoveryService {
  if (!singletonDiscoveryService) {
    singletonDiscoveryService = new ChannelPluginAutoDiscoveryService();
  }
  return singletonDiscoveryService;
}

export function resetChannelPluginAutoDiscoveryService(): void {
  singletonDiscoveryService = null;
  discoveryExecuted = false;
}
