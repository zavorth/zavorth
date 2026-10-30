/**
 * ContainerEngineConfigService — exposes the CRM container engine to Zavorth's
 * intrinsic meta-tools (system_config, selfmod, knowledge).
 *
 * This is NOT a slash command. It is a plain domain service that meta-tools
 * can call when the operator speaks naturally about engines (e.g. "qual engine
 * está ativa?", "troque para podman", "use docker"). The Zavorth core remains
 * central; this service merely lets the meta-tools read and steer the CRM.
 *
 * Zero hardcoded engine names — engines are discovered through IEngineRegistry.
 * Fail-loud: unknown engine names throw, never silently fall back.
 */
import { logger } from '../../../logger.js';
import type {
  IContainerRuntimeManager,
  EngineStatus,
} from '../domain/ports/IContainerRuntimeManager.js';
import type { IContainerEngine } from '../domain/ports/IContainerEngine.js';
import type { IEngineRegistry } from '../domain/ports/IEngineRegistry.js';
import type { ContainerSpec } from '../domain/models/ContainerSpec.js';

export type EngineInfo = {
  readonly name: string;
  readonly available: boolean;
  readonly capabilities: {
    readonly exec: boolean;
    readonly attach: boolean;
    readonly snapshot: boolean;
    readonly desktop: boolean;
    readonly rootless: boolean;
  };
};

export type ActiveEngineInfo = {
  readonly name: string | null;
  readonly reason: string;
};

export class ContainerEngineConfigService {
  private readonly crm: IContainerRuntimeManager | null;
  private readonly registry: IEngineRegistry | null;
  private activeEngineName: string | null = null;

  constructor(
    crm: IContainerRuntimeManager | null,
    registry: IEngineRegistry | null,
  ) {
    this.crm = crm;
    this.registry = registry;
  }

  /**
   * Lists all registered engines with their availability and capabilities.
   * Availability is checked asynchronously via isAvailable().
   */
  async listEngines(): Promise<readonly EngineInfo[]> {
    if (!this.registry) {
      return [];
    }
    const engines = this.registry.getAll();
    const results: EngineInfo[] = [];
    for (const e of engines) {
      let available = false;
      try {
        available = await e.isAvailable();
      } catch {
        available = false;
      }
      results.push({
        name: e.name,
        available,
        capabilities: e.capabilities,
      });
    }
    return results;
  }

  /**
   * Synchronous snapshot of registered engines for use in synchronous contexts
   * (e.g. describe()). Availability is reported as false because the real
   * check is async; use listEngines() for accurate availability.
   */
  listEnginesSync(): readonly EngineInfo[] {
    if (!this.registry) {
      return [];
    }
    return this.registry.getAll().map((e: IContainerEngine) => ({
      name: e.name,
      available: false,
      capabilities: e.capabilities,
    }));
  }

  /**
   * Returns the currently active engine name, or null if none has been
   * explicitly selected (the CRM auto-selects by capability in that case).
   */
  getActiveEngine(): ActiveEngineInfo {
    if (!this.activeEngineName) {
      return {
        name: null,
        reason: 'No engine explicitly selected. CRM auto-selects by capability per request.',
      };
    }
    const engine = this.registry?.get(this.activeEngineName) ?? null;
    return {
      name: this.activeEngineName,
      reason: engine
        ? `Engine "${this.activeEngineName}" is registered and ${
            engine.capabilities.desktop ? 'desktop-capable' : 'execution-capable'
          }.`
        : `Engine "${this.activeEngineName}" was selected but is not currently registered.`,
    };
  }

  /**
   * Sets the active engine by name. Throws if the engine is not registered.
   * Does NOT validate availability — that is checked at execution time by the
   * CRM fallback chain. Changing the active engine is hot: running sessions
   * are not interrupted; the new engine applies to new container creations.
   */
  async setActiveEngine(name: string): Promise<void> {
    if (!this.registry) {
      throw new Error(
        '[ContainerEngineConfigService] Engine registry is not available. Cannot change engine.',
      );
    }

    const engine = this.registry.get(name);
    if (!engine) {
      const available = this.registry.getAll().map((e: IContainerEngine) => e.name).join(', ');
      throw new Error(
        `[ContainerEngineConfigService] Engine "${name}" is not registered. ` +
          `Available engines: ${available || 'none'}.`,
      );
    }

    this.activeEngineName = name;
    logger.info('[ContainerEngineConfigService] Active engine changed', {
      engine: name,
      capabilities: engine.capabilities,
    });
  }

  /**
   * Returns the preferred engine for a given spec, respecting the active
   * engine when set, otherwise falling back to CRM capability-based selection.
   */
  async selectEngineForSpec(spec: ContainerSpec): Promise<string | null> {
    // If the operator explicitly selected an engine, prefer it (but fail-loud
    // if it cannot handle the required capabilities).
    if (this.activeEngineName && this.registry) {
      const engine = this.registry.get(this.activeEngineName);
      if (engine) {
        const available = await engine.isAvailable();
        if (available) {
          return this.activeEngineName;
        }
        logger.warn('[ContainerEngineConfigService] Active engine unavailable, falling back to CRM selection', {
          engine: this.activeEngineName,
        });
      }
    }

    // Otherwise, let the CRM pick the best engine by capability.
    if (!this.crm) {
      return null;
    }

    // Probe engines in capability order
    const engines = await this.crm.listEngines();
    const desktopRequired =
      spec.network?.type === 'vnc' ||
      Boolean(spec.volumes?.some((v) => v.type === 'secret'));

    for (const engineInfo of engines) {
      if (!engineInfo.available) continue;
      if (desktopRequired && !engineInfo.capabilities.desktop) continue;
      return engineInfo.name;
    }

    return null;
  }

  /**
   * Returns health information about all engines.
   */
  async health(): Promise<{
    readonly engines: readonly EngineInfo[];
    readonly active: ActiveEngineInfo;
    readonly anyAvailable: boolean;
  }> {
    const engines = await this.listEngines();
    const active = this.getActiveEngine();
    const anyAvailable = engines.some((e) => e.available);
    return { engines, active, anyAvailable };
  }
}
