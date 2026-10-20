import {
  parseChannelPluginCatalog,
  type ChannelPluginCatalog,
  type ChannelPluginCatalogEntry,
} from '../../application/plugins/ChannelPluginCatalogContract.js';
import type { ChannelPlugin, ChannelPluginModule } from '../../application/plugins/ChannelPluginContract.js';
import type { ChannelPluginManifest } from '../../application/plugins/ChannelPluginManifest.js';
import {
  listChannelGatewayModules,
  type IChannelGatewayModule,
} from './ChannelGatewayModuleRegistry.js';

/**
 * ChannelPluginRegistry (Phase P8/S0) — the SINGLE unified registry of
 * channel plugins. It absorbs the legacy module registry (transitions tier)
 * and layers the declarative catalog on top, becoming the only activation
 * authority the bootstrap consults.
 *
 * Fail-closed catalog policy:
 * - A catalog entry without a registered plugin is catalog drift -> load error.
 * - Exactly ONE enabled plugin may be primary -> zero or many is a load error.
 * - A registered plugin absent from the catalog is NOT enabled (what is not
 *   declared does not run) and is surfaced as a warning diagnostic.
 */

export type ChannelPluginTier = 'plugin' | 'legacy';

export interface ChannelPluginRegistration {
  readonly id: string;
  readonly tier: ChannelPluginTier;
  /** Present only for full-form plugins; legacy modules migrate in P8/S2. */
  readonly manifest: ChannelPluginManifest | null;
  readonly module: ChannelPluginModule;
  readonly enabled: boolean;
  readonly primary: boolean;
  readonly hasSurfaceGateway: boolean;
  readonly configured: boolean;
}

interface RegistryRecord {
  tier: ChannelPluginTier;
  manifest: ChannelPluginManifest | null;
  module: ChannelPluginModule;
}

export class ChannelPluginRegistry {
  private readonly records = new Map<string, RegistryRecord>();
  private catalog: ChannelPluginCatalog | null = null;
  private readonly catalogEntries = new Map<string, ChannelPluginCatalogEntry>();

  /**
   * Register a full-form plugin (validated manifest + module). Duplicate ids
   * fail closed — one plugin, one identity.
   */
  public registerChannelPlugin(plugin: ChannelPlugin): void {
    if (!plugin || !plugin.manifest || typeof plugin.manifest.id !== 'string') {
      throw new Error('ChannelPluginRegistry.registerChannelPlugin requires a validated ChannelPlugin (use defineChannelPlugin).');
    }
    const id = this.normalizeId(plugin.manifest.id);
    if (this.records.has(id)) {
      throw new Error(`Channel plugin "${id}" is already registered; duplicate plugin registration is a contract violation.`);
    }
    this.records.set(id, { tier: 'plugin', manifest: plugin.manifest, module: plugin.module });
  }

  /**
   * Absorb legacy self-registered gateway modules (transitions tier). Legacy
   * modules keep working through the catalog exactly like full plugins; they
   * migrate to the manifest form in P8/S2.
   */
  public adoptLegacyChannelGatewayModules(options: { force?: boolean } = {}): number {
    let adopted = 0;
    for (const legacy of listChannelGatewayModules()) {
      const id = this.normalizeId(legacy.id);
      if (!id) {
        continue;
      }
      const record: RegistryRecord = {
        tier: 'legacy',
        manifest: null,
        module: this.legacyModuleAsPluginModule(legacy),
      };
      const existing = this.records.get(id);
      if (existing) {
        if (existing.tier === 'plugin' && !options.force) {
          // A full plugin owns its identity; the legacy twin is ignored.
          continue;
        }
      }
      this.records.set(id, record);
      adopted += 1;
    }
    return adopted;
  }

  /**
   * Load + validate the declarative catalog. Replaces any previous catalog
   * state (idempotent reload). Throws on any policy violation.
   */
  public loadChannelPluginCatalog(rawCatalog: unknown): ChannelPluginCatalog {
    const catalog = parseChannelPluginCatalog(rawCatalog);

    const seen = new Set<string>();
    for (const entry of catalog.plugins) {
      if (seen.has(entry.id)) {
        throw new Error(`Invalid channel plugin catalog: duplicate entry for plugin "${entry.id}".`);
      }
      seen.add(entry.id);
      if (!this.records.has(entry.id)) {
        throw new Error(
          `Invalid channel plugin catalog: entry "${entry.id}" has no registered plugin (catalog drift — remove the entry or restore the plugin).`,
        );
      }
    }

    const primaryEntries = catalog.plugins.filter((entry) => entry.primary && entry.enabled);
    if (primaryEntries.length === 0) {
      throw new Error('Invalid channel plugin catalog: exactly one ENABLED plugin must declare primary: true (found none).');
    }
    if (primaryEntries.length > 1) {
      throw new Error(
        `Invalid channel plugin catalog: exactly one ENABLED plugin may be primary (found ${primaryEntries.length}: ${primaryEntries.map((entry) => entry.id).join(', ')}).`,
      );
    }

    this.catalog = catalog;
    this.catalogEntries.clear();
    for (const entry of catalog.plugins) {
      this.catalogEntries.set(entry.id, entry);
    }
    return catalog;
  }

  /** Merged, read-only view of every registration with its catalog state. */
  public listChannelPlugins(): ChannelPluginRegistration[] {
    return [...this.records.entries()].map(([id, record]) => {
      const entry = this.catalogEntries.get(id) ?? null;
      return {
        id,
        tier: record.tier,
        manifest: record.manifest,
        module: record.module,
        enabled: entry ? entry.enabled : false,
        primary: entry ? entry.primary && entry.enabled : false,
        hasSurfaceGateway: typeof record.module.createSurfaceGateway === 'function',
        configured: this.safeIsConfigured(record.module),
      };
    });
  }

  public resolveChannelPlugin(id: string): ChannelPluginRegistration | null {
    const normalized = this.normalizeId(id);
    return this.listChannelPlugins().find((registration) => registration.id === normalized) ?? null;
  }

  /** The primary control-surface plugin (enabled + primary), or null pre-load. */
  public resolvePrimarySurfacePlugin(): ChannelPluginRegistration | null {
    return this.listChannelPlugins().find((registration) => registration.primary) ?? null;
  }

  public getPrimarySurfaceId(): string | null {
    return this.resolvePrimarySurfacePlugin()?.id ?? null;
  }

  public isChannelPluginEnabled(id: string): boolean {
    const normalized = this.normalizeId(id);
    const entry = this.catalogEntries.get(normalized);
    return entry ? entry.enabled : false;
  }

  /** Enabled plugins that contribute a surface gateway (catalog-filtered). */
  public listEnabledSurfaceModules(): ChannelPluginModule[] {
    return this.listChannelPlugins()
      .filter((registration) => registration.enabled && registration.hasSurfaceGateway)
      .map((registration) => registration.module);
  }

  /** Diagnostics for registered-but-undeclared plugins (warn-worthy). */
  public listUndeclaredPluginIds(): string[] {
    return [...this.records.keys()]
      .filter((id) => !this.catalogEntries.has(id))
      .sort();
  }

  public getCatalog(): ChannelPluginCatalog | null {
    return this.catalog;
  }

  public clear(): void {
    this.records.clear();
    this.catalog = null;
    this.catalogEntries.clear();
  }

  private legacyModuleAsPluginModule(legacy: IChannelGatewayModule): ChannelPluginModule {
    return {
      createGateway: (options) => legacy.createGateway(options),
      ...(typeof legacy.createSurfaceGateway === 'function'
        ? { createSurfaceGateway: (context: unknown) => legacy.createSurfaceGateway?.(context) }
        : {}),
      isConfigured: () => this.safeIsConfigured(legacy),
    };
  }

  private safeIsConfigured(module: { isConfigured?: () => boolean }): boolean {
    try {
      return typeof module.isConfigured === 'function' ? module.isConfigured() === true : false;
    } catch {
      // A throwing configuration predicate means "not provably configured".
      // The plugin stays registered but reports unconfigured; the boot log
      // carries the diagnostic through listChannelPlugins consumers.
      return false;
    }
  }

  private normalizeId(id: string): string {
    return String(id || '').trim().toLowerCase();
  }
}

let singletonRegistry: ChannelPluginRegistry | null = null;

/** Process-wide unified registry (bootstrap composition root). */
export function getChannelPluginRegistry(): ChannelPluginRegistry {
  if (!singletonRegistry) {
    singletonRegistry = new ChannelPluginRegistry();
  }
  return singletonRegistry;
}

/** Test seam: discard the singleton state. */
export function resetChannelPluginRegistry(): void {
  if (singletonRegistry) {
    singletonRegistry.clear();
  }
  singletonRegistry = null;
}
