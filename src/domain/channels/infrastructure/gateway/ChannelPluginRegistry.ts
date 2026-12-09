import {
  parseChannelPluginCatalog,
  type ChannelPluginCatalog,
  type ChannelPluginCatalogEntry,
} from '../../application/plugins/ChannelPluginCatalogContract.js';
import type { ChannelPlugin, ChannelPluginModule } from '../../application/plugins/ChannelPluginContract.js';
import type { ChannelPluginManifest } from '../../application/plugins/ChannelPluginManifest.js';
import { ChannelCapabilityAdoptionService } from '../../application/capabilities/ChannelCapabilityAdoptionService.js';
import { logger } from '../../../../logger.js';

/**
 * Adoption port: registration is adoption. The registry hands every
 * successfully registered plugin to this port so the channel is born fed
 * (surface profile + complete declared evidence + optional live probe).
 * Injected for tests; production composes the application service.
 */
export interface ChannelCapabilityAdopterPort {
  adopt(plugin: ChannelPlugin): unknown;
  probeAtLoad(channelId: string): Promise<unknown>;
}

export interface ChannelPluginRegistryOptions {
  /**
   * Adoption port. `undefined` composes the production adoption service;
   * `null` disables adoption explicitly for isolated registry unit tests.
   */
  readonly capabilityAdopter?: ChannelCapabilityAdopterPort | null;
}

/**
 * ChannelPluginRegistry (Phase P8/S2) — the SINGLE unified registry of
 * channel plugins. Every channel registers here in full plugin form
 * (defineChannelPlugin) and the declarative catalog layers on top as the
 * only activation authority the bootstrap consults.
 *
 * Fail-closed catalog policy:
 * - A catalog entry without a registered plugin is catalog drift -> load error.
 * - Exactly ONE enabled plugin may be primary -> zero or many is a load error.
 * - A registered plugin absent from the catalog is NOT enabled (what is not
 *   declared does not run) and is surfaced as a warning diagnostic.
 */

export type ChannelPluginTier = 'plugin';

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

/**
 * Hot-swap session (Phase P8/S4): a fail-closed registration window in which
 * re-declaring an already-registered plugin id REPLACES it instead of
 * throwing. Cache-busted module re-imports (runtime reload) declare their
 * plugins again; the session makes that idempotent and reversible — commit
 * keeps the new registrations, rollback restores the exact pre-session state.
 */
export interface ChannelPluginHotSwapSession {
  /** Keep the swapped-in registrations. */
  commit(): void;
  /** Restore the exact registration state captured when the session opened. */
  rollback(): void;
  /** True until commit or rollback runs. */
  readonly isOpen: boolean;
}

export class ChannelPluginRegistry {
  private readonly records = new Map<string, RegistryRecord>();
  private catalog: ChannelPluginCatalog | null = null;
  private readonly catalogEntries = new Map<string, ChannelPluginCatalogEntry>();
  /** Open hot-swap session (at most one — concurrent swaps fail closed). */
  private hotSwapSnapshot: Map<string, RegistryRecord> | null = null;
  /** Adoption port — resolved lazily so isolated registries never open storage. */
  private capabilityAdopter: ChannelCapabilityAdopterPort | null;
  private readonly adoptionDisabled: boolean;
  private readonly pendingProbes = new Set<Promise<void>>();

  public constructor(options: ChannelPluginRegistryOptions = {}) {
    this.adoptionDisabled = options.capabilityAdopter === null;
    this.capabilityAdopter = options.capabilityAdopter ?? null;
  }

  /**
   * Register a full-form plugin (validated manifest + module). Duplicate ids
   * fail closed — one plugin, one identity.
   */
  public registerChannelPlugin(plugin: ChannelPlugin): void {
    if (!plugin || !plugin.manifest || typeof plugin.manifest.id !== 'string') {
      throw new Error('ChannelPluginRegistry.registerChannelPlugin requires a validated ChannelPlugin (use defineChannelPlugin).');
    }
    const id = this.normalizeId(plugin.manifest.id);
    if (this.records.has(id) && !this.hotSwapSnapshot) {
      throw new Error(`Channel plugin "${id}" is already registered; duplicate plugin registration is a contract violation.`);
    }
    this.records.set(id, { tier: 'plugin', manifest: plugin.manifest, module: plugin.module });
    this.adoptCapabilities(plugin);
  }

  /**
   * Unregister a plugin (P8/S4 hot-swap). Fail-closed: an ENABLED catalog
   * entry pins its plugin — disable the plugin through the declarative
   * catalog first, otherwise the next catalog load would report drift.
   */
  public unregisterChannelPlugin(id: string): void {
    const normalized = this.normalizeId(id);
    if (!this.records.has(normalized)) {
      throw new Error(`Channel plugin "${normalized}" is not registered.`);
    }
    const entry = this.catalogEntries.get(normalized);
    if (entry && entry.enabled) {
      throw new Error(
        `Channel plugin "${normalized}" is enabled in the declarative catalog; disable it before unregistering (fail-closed: unregistering an enabled plugin would strand its catalog entry).`,
      );
    }
    this.records.delete(normalized);
  }

  /**
   * Open a hot-swap session (P8/S4): inside the window, re-declaring an
   * existing plugin id replaces it; commit keeps the result, rollback
   * restores the exact pre-session registrations. One session at a time.
   */
  public beginHotSwapSession(): ChannelPluginHotSwapSession {
    if (this.hotSwapSnapshot) {
      throw new Error('A channel plugin hot-swap session is already open; concurrent swaps are a contract violation.');
    }
    const snapshot = new Map(this.records);
    this.hotSwapSnapshot = snapshot;
    let open = true;
    const close = (): Map<string, RegistryRecord> | null => {
      const captured = this.hotSwapSnapshot;
      this.hotSwapSnapshot = null;
      open = false;
      return captured;
    };
    return {
      commit: () => {
        if (!open) return;
        close();
      },
      rollback: () => {
        if (!open) return;
        const captured = close();
        if (captured) {
          this.records.clear();
          for (const [key, value] of captured) {
            this.records.set(key, value);
          }
        }
      },
      get isOpen(): boolean {
        return open;
      },
    };
  }

  /**
   * Load + validate the declarative catalog. Replaces any previous catalog
   * state (idempotent reload). Throws on any policy violation.
   */
  public loadChannelPluginCatalog(
    rawCatalog: unknown,
    options?: { readonly loadedOnlyIds?: readonly string[] },
  ): ChannelPluginCatalog {
    const catalog = parseChannelPluginCatalog(rawCatalog);
    const loadedFilter =
      options?.loadedOnlyIds && options.loadedOnlyIds.length > 0
        ? new Set(options.loadedOnlyIds)
        : null;

    const seen = new Set<string>();
    for (const entry of catalog.plugins) {
      if (seen.has(entry.id)) {
        throw new Error(`Invalid channel plugin catalog: duplicate entry for plugin "${entry.id}".`);
      }
      seen.add(entry.id);
      const mustBeRegistered =
        !loadedFilter || loadedFilter.has(entry.id) || (entry.primary && entry.enabled);
      if (mustBeRegistered && !this.records.has(entry.id)) {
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

  /**
   * The channel's declared repair policy (its "doctor on call"), or null when
   * the plugin did not declare one. The central repair harness consults this
   * — it never imports a channel package's internals.
   */
  public resolveChannelRepairPolicy(id: string): ChannelPluginModule['repairPolicy'] | null {
    const normalized = this.normalizeId(id);
    const record = this.records.get(normalized);
    return record?.module.repairPolicy ?? null;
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

  /** True when the declarative catalog explicitly declares this plugin id. */
  public hasChannelPluginCatalogEntry(id: string): boolean {
    return this.catalogEntries.has(this.normalizeId(id));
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

  private resolveAdopter(): ChannelCapabilityAdopterPort | null {
    if (this.adoptionDisabled) {
      return null;
    }
    if (!this.capabilityAdopter) {
      this.capabilityAdopter = new ChannelCapabilityAdoptionService();
    }
    return this.capabilityAdopter;
  }

  /**
   * Registration IS adoption: the plugin's declared surface and capabilities
   * are adopted before any message can be rendered, and its live probe runs
   * once at load. Adoption is fail-soft by contract — a storage or profile
   * failure never strands a registered plugin, but it is never silent.
   */
  private adoptCapabilities(plugin: ChannelPlugin): void {
    const adopter = this.resolveAdopter();
    if (!adopter) {
      return;
    }
    try {
      adopter.adopt(plugin);
    } catch (error: unknown) {
      logger.warn('[ChannelPluginRegistry] capability adoption failed; plugin stays registered', {
        pluginId: plugin.manifest.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    const channelId = String(plugin.manifest.id || '').trim().toLowerCase();
    const probe: Promise<void> = Promise.resolve()
      .then(() => adopter.probeAtLoad(channelId))
      .then(() => undefined)
      .catch((error: unknown) => {
        logger.warn('[ChannelPluginRegistry] capability probe at load failed', {
          pluginId: channelId,
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        this.pendingProbes.delete(probe);
      });
    this.pendingProbes.add(probe);
  }

  /** Settles every in-flight load-time probe (tests, bootstrap diagnostics). */
  public async whenCapabilityProbesSettled(): Promise<void> {
    while (this.pendingProbes.size > 0) {
      await Promise.all([...this.pendingProbes]);
    }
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
