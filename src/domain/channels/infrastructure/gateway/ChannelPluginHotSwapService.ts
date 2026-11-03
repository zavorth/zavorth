import type { RuntimeCapabilityStatePublication } from '../../../../contracts/runtime/RuntimeCapabilityDescriptor.js';
import { logger } from '../../../../logger.js';
import {
  ChannelGatewayFactory,
} from './ChannelGatewayFactory.js';
import type { WebhookGatewayOptions } from '../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import type { ChannelGatewayWiring } from './channelGatewayBoot.js';
import {
  getChannelPluginRegistry,
  type ChannelPluginRegistration,
} from './ChannelPluginRegistry.js';
import {
  loadChannelGatewayModuleUntilRegistered,
  reloadChannelGatewayModuleFor,
} from './loadChannelGatewayModules.js';
import { updateChannelPluginCatalog } from './channelPluginCatalogFile.js';

/**
 * ChannelPluginHotSwapService (Phase P8/S4 — SALTO 1).
 *
 * Enable / disable / reload a channel plugin AT RUNTIME, without restarting
 * the agent. Every operation is fail-closed and lands on the single source
 * of truth FIRST: the declarative catalog on disk (crash-safe — a restart
 * replays the same decision), then the unified registry, then the live
 * gateway lifecycle, then the capability state publication.
 *
 * Layering: this service orchestrates existing seams (registry, scan
 * loader, catalog file, boot wiring, lifecycle bus) — it owns NO channel
 * knowledge and invents NO second catalog.
 */

/** The exact lifecycle states the boot already publishes per channel. */
export type ChannelSwapState = 'active' | 'degraded' | 'dormant';

export interface ChannelSwapPorts {
  /**
   * Persist the catalog mutation to disk and RETURN the persisted raw
   * document (seam for tests — the in-memory harness returns its own
   * document). The service reloads exactly what was persisted, so the disk
   * and the registry never diverge.
   */
  persistCatalog(
    mutate: (document: { version: number; plugins: Array<Record<string, unknown>> }) => void,
    catalogPath?: string,
  ): unknown;
  /** Re-validate + apply a new catalog document into the unified registry. */
  reloadRegistryCatalog(rawCatalog: unknown): void;
  /** Import register modules until the id is registered (hot enable). */
  loadUntilRegistered(id: string): Promise<boolean>;
  /** Cache-busted re-import of the plugin's register module (hot reload). */
  reloadModuleFor(id: string): Promise<string | null>;
  /** Start the live transport for a channel (wiring-aware). */
  startGateway(id: string): Promise<void>;
  /** Stop the live transport for a channel (wiring-aware). */
  stopGateway(id: string): Promise<void>;
  /** Whether the channel's live transport reports running. */
  isGatewayRunning(id: string): boolean;
  /** Publish the capability state (same shape as the boot). */
  publishState(publication: RuntimeCapabilityStatePublication): void;
}

export interface ChannelSwapResult {
  readonly id: string;
  readonly action: 'enable' | 'disable' | 'reload';
  readonly state: ChannelSwapState;
  readonly message: string;
  readonly moduleUrl?: string;
}

export interface SwappablePluginView {
  readonly id: string;
  readonly label: string;
  readonly enabled: boolean;
  readonly primary: boolean;
  readonly configured: boolean;
  readonly running: boolean;
  readonly hasSurfaceGateway: boolean;
}

export interface ChannelPluginHotSwapOptions {
  /** Operator attribution carried into logs and diagnostics. */
  requestedBy?: string;
  /** Explicit catalog path override (defaults to the house resolution). */
  catalogPath?: string;
}

export class ChannelPluginHotSwapService {
  constructor(private readonly ports: ChannelSwapPorts) {}

  /** Every plugin with its activation and live-transport state (surface for /channels). */
  public listSwappablePlugins(): SwappablePluginView[] {
    return getChannelPluginRegistry().listChannelPlugins().map((registration) => ({
      id: registration.id,
      label: registration.manifest?.label ?? registration.id,
      enabled: registration.enabled,
      primary: registration.primary,
      configured: registration.configured,
      running: this.ports.isGatewayRunning(registration.id),
      hasSurfaceGateway: registration.hasSurfaceGateway,
    }));
  }

  /**
   * LIGAR a plugin at runtime: load its module if the process has not, flip
   * the catalog entry on (persist first), re-validate into the registry,
   * start the live transport, publish active.
   */
  public async enableChannelPlugin(id: string, options: ChannelPluginHotSwapOptions = {}): Promise<ChannelSwapResult> {
    const registration = await this.ensureRegistered(id);
    if (registration.enabled && this.ports.isGatewayRunning(registration.id)) {
      return this.result(registration.id, 'enable', 'active', `${this.label(registration)} is already enabled and running (idempotent no-op).`);
    }

    this.persistToggle(registration.id, true, options.catalogPath);

    try {
      await this.ports.startGateway(registration.id);
    } catch (error: unknown) {
      const detail = describeError(error);
      this.publish(registration, 'degraded', `${this.label(registration)} enabled in the catalog but failed to start: ${detail}`);
      throw new Error(`Channel plugin "${registration.id}" was enabled in the catalog but its transport failed to start: ${detail}`);
    }

    const message = `${this.label(registration)} enabled at runtime (requested by ${options.requestedBy ?? 'system'}).`;
    this.publish(registration, 'active', message);
    logger.info(`[ChannelHotSwap] ${message}`);
    return this.result(registration.id, 'enable', 'active', message);
  }

  /**
   * DESLIGAR a plugin at runtime: stop the live transport FIRST (if the
   * stop fails the disable aborts — the channel keeps running rather than
   * lying), then flip the catalog entry off (persist first), then publish
   * dormant. The primary cannot be disabled while it is the enabled
   * primary (fail-closed catalog invariant — re-point primary first).
   */
  public async disableChannelPlugin(id: string, options: ChannelPluginHotSwapOptions = {}): Promise<ChannelSwapResult> {
    const registration = this.requireRegistered(id);
    if (registration.primary) {
      throw new Error(
        `Channel plugin "${registration.id}" is the enabled primary control surface; re-point primary: true to another enabled plugin in the declarative catalog before disabling it.`,
      );
    }
    if (!registration.enabled) {
      return this.result(registration.id, 'disable', 'dormant', `${this.label(registration)} is already disabled (idempotent no-op).`);
    }

    try {
      await this.ports.stopGateway(registration.id);
    } catch (error: unknown) {
      const detail = describeError(error);
      this.publish(registration, 'degraded', `${this.label(registration)} failed to stop during disable: ${detail}`);
      throw new Error(`Channel plugin "${registration.id}" could not be disabled: its transport failed to stop (${detail}). The catalog was NOT changed.`);
    }

    this.persistToggle(registration.id, false, options.catalogPath);

    const message = `${this.label(registration)} disabled at runtime (requested by ${options.requestedBy ?? 'system'}).`;
    this.publish(registration, 'dormant', message);
    logger.info(`[ChannelHotSwap] ${message}`);
    return this.result(registration.id, 'disable', 'dormant', message);
  }

  /**
   * RECARREGAR a plugin at runtime: cache-busted re-import of its register
   * module inside a hot-swap session (replaced registrations; rollback on
   * failure keeps the old module live), then restart the transport when it
   * was running. The catalog is untouched — reload swaps CODE, not state.
   */
  public async reloadChannelPlugin(id: string, options: ChannelPluginHotSwapOptions = {}): Promise<ChannelSwapResult> {
    const registration = this.requireRegistered(id);
    const wasRunning = this.ports.isGatewayRunning(registration.id) && registration.enabled;

    if (wasRunning) {
      try {
        await this.ports.stopGateway(registration.id);
      } catch (error: unknown) {
        const detail = describeError(error);
        this.publish(registration, 'degraded', `${this.label(registration)} failed to stop during reload: ${detail}`);
        throw new Error(`Channel plugin "${registration.id}" reload aborted: its transport failed to stop (${detail}).`);
      }
    }

    let moduleUrl: string | null = null;
    const registry = getChannelPluginRegistry();
    const session = registry.beginHotSwapSession();
    try {
      moduleUrl = await this.ports.reloadModuleFor(registration.id);
      if (!moduleUrl) {
        throw new Error(`no register module declares channel plugin "${registration.id}"`);
      }
      session.commit();
    } catch (error: unknown) {
      session.rollback();
      const detail = describeError(error);
      logger.error(`[ChannelHotSwap] reload of "${registration.id}" failed and rolled back: ${detail}`);
      if (wasRunning) {
        try {
          await this.ports.startGateway(registration.id);
        } catch (startError: unknown) {
          this.publish(registration, 'degraded', `${this.label(registration)} reload failed and its previous transport also failed to restart: ${describeError(startError)}`);
        }
      }
      this.publish(registration, 'degraded', `${this.label(registration)} reload failed, rolled back to the previous module: ${detail}`);
      throw new Error(`Channel plugin "${registration.id}" reload failed and rolled back: ${detail}`);
    }

    if (!wasRunning) {
      const message = `${this.label(registration)} module reloaded (transport was not running; new code activates on next enable) (requested by ${options.requestedBy ?? 'system'}).`;
      logger.info(`[ChannelHotSwap] ${message}`);
      return this.result(registration.id, 'reload', 'dormant', message, moduleUrl);
    }

    try {
      await this.ports.startGateway(registration.id);
    } catch (error: unknown) {
      const detail = describeError(error);
      this.publish(registration, 'degraded', `${this.label(registration)} reloaded but failed to start: ${detail}`);
      throw new Error(`Channel plugin "${registration.id}" module reloaded but its transport failed to start: ${detail}`);
    }

    const message = `${this.label(registration)} reloaded at runtime (requested by ${options.requestedBy ?? 'system'}).`;
    this.publish(registration, 'active', message);
    logger.info(`[ChannelHotSwap] ${message}`);
    return this.result(registration.id, 'reload', 'active', message, moduleUrl);
  }

  // ── internals ──

  /** Resolve the registration, hot-loading its module when the process has not. */
  private async ensureRegistered(id: string): Promise<ChannelPluginRegistration> {
    const registry = getChannelPluginRegistry();
    const existing = registry.resolveChannelPlugin(id);
    if (existing) return existing;
    const loaded = await this.ports.loadUntilRegistered(id);
    const registration = registry.resolveChannelPlugin(id);
    if (!registration) {
      throw new Error(
        loaded
          ? `Channel plugin "${id}" did not register itself after its module load; the plugin folder is broken or the id is wrong.`
          : `Channel plugin "${id}" is not registered and no plugin folder declares it (fail-closed hot enable).`,
      );
    }
    return registration;
  }

  private requireRegistered(id: string): ChannelPluginRegistration {
    const registration = getChannelPluginRegistry().resolveChannelPlugin(id);
    if (!registration) {
      throw new Error(`Channel plugin "${id}" is not registered; enable it first (hot reload swaps a REGISTERED plugin's code).`);
    }
    return registration;
  }

  /** Persist the enabled flip to the catalog file (the crash-safe first write), then re-validate exactly what was persisted. */
  private persistToggle(id: string, enabled: boolean, catalogPath?: string): void {
    const target = id.trim().toLowerCase();
    const persisted = this.ports.persistCatalog((document) => {
      let entry = document.plugins.find((candidate) => String(candidate.id ?? '').trim().toLowerCase() === target);
      if (!entry) {
        // A registered-but-undeclared plugin gains its entry on hot enable.
        entry = { id: target, enabled, primary: false };
        document.plugins.push(entry);
        return;
      }
      entry.enabled = enabled;
    }, catalogPath);
    this.ports.reloadRegistryCatalog(persisted);
  }

  private publish(registration: ChannelPluginRegistration, state: ChannelSwapState, detail: string): void {
    this.ports.publishState({
      capabilityId: registration.id,
      category: 'channel',
      label: this.label(registration),
      state,
      detail,
    });
  }

  private label(registration: ChannelPluginRegistration): string {
    return registration.manifest?.label ?? registration.id;
  }

  private result(
    id: string,
    action: ChannelSwapResult['action'],
    state: ChannelSwapState,
    message: string,
    moduleUrl?: string,
  ): ChannelSwapResult {
    return moduleUrl === undefined ? { id, action, state, message } : { id, action, state, message, moduleUrl };
  }
}

/** Build the ports object from its collaborators (test seam). */
export interface ChannelSwapRuntimeSeams {
  /** Boot wiring for the long-running transports (nine channel packages). */
  wiring: ChannelGatewayWiring;
  /** Gateway construction options for wiring-less (outbox/webhook) plugins. */
  gatewayOptions?: Partial<WebhookGatewayOptions>;
  publishState(publication: RuntimeCapabilityStatePublication): void;
}

/**
 * Production ports: the boot wiring drives long-running transports; plugins
 * without a wiring entry (the outbox/webhook simple family) construct on
 * demand through the unified factory and are passive by design.
 */
export function composeChannelSwapPorts(seams: ChannelSwapRuntimeSeams): ChannelSwapPorts {
  const liveGateways = new Map<string, unknown>();
  const entryFor = (id: string) => seams.wiring[id];
  return {
    async loadUntilRegistered(id: string) {
      return loadChannelGatewayModuleUntilRegistered(id);
    },
    async reloadModuleFor(id: string) {
      return reloadChannelGatewayModuleFor(id);
    },
    persistCatalog(mutate, catalogPath) {
      return updateChannelPluginCatalog({ mutate, catalogPath });
    },
    reloadRegistryCatalog(rawCatalog) {
      getChannelPluginRegistry().loadChannelPluginCatalog(rawCatalog);
    },
    async startGateway(id: string) {
      const entry = entryFor(id);
      if (entry?.start) {
        await Promise.resolve(entry.start());
        return;
      }
      const registration = getChannelPluginRegistry().resolveChannelPlugin(id);
      if (!registration) {
        throw new Error(`Cannot start "${id}": the plugin is not registered.`);
      }
      const gateway = ChannelGatewayFactory.createGateway(id, seams.gatewayOptions);
      if (!gateway) {
        throw new Error(`Cannot start "${id}": the unified factory could not construct its gateway.`);
      }
      liveGateways.set(id, gateway);
    },
    async stopGateway(id: string) {
      const entry = entryFor(id);
      if (entry?.stop) {
        await Promise.resolve(entry.stop());
        return;
      }
      const gateway = liveGateways.get(id) as { stop?: () => unknown } | undefined;
      if (gateway?.stop) {
        await Promise.resolve(gateway.stop());
      }
      liveGateways.delete(id);
    },
    isGatewayRunning(id: string) {
      const entry = entryFor(id);
      if (entry?.probeRuntime) {
        try {
          const probe = entry.probeRuntime();
          return !!(probe && typeof (probe as { then?: unknown }).then === 'object'
            ? false
            : (probe as { running?: boolean }).running);
        } catch {
          return false;
        }
      }
      return liveGateways.has(id);
    },
    publishState(publication) {
      seams.publishState(publication);
    },
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

let singletonHotSwapService: ChannelPluginHotSwapService | null = null;

/**
 * Compose + expose the process-wide hot-swap service (bootstrap composition
 * root). The surface layer (CLI, chat commands, gateway spine) resolves it
 * through the getter; until composition it reports absent and callers stay
 * dormant — no eager construction outside the boot.
 */
export function configureChannelPluginHotSwapService(ports: ChannelSwapPorts): ChannelPluginHotSwapService {
  singletonHotSwapService = new ChannelPluginHotSwapService(ports);
  return singletonHotSwapService;
}

/** The composed hot-swap service, or null before the surface composition. */
export function getChannelPluginHotSwapService(): ChannelPluginHotSwapService | null {
  return singletonHotSwapService;
}
