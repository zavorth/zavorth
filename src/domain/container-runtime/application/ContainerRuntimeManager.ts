import type {
  IContainerEngine,
  IEngineRegistry,
  IContainerRuntimeManager,
  IEngineSelector,
  IHealthMonitor,
  ContainerSpec,
  ContainerHandle,
  ExecRequest,
  ExecResult,
  EngineStatus,
  EngineCapabilities,
  EnginePreferences,
  ManagerHealth,
  HealthCheckResult,
} from '../domain/ports/index.js';
import { EngineSelector } from '../domain/services/EngineSelector.js';
import { FallbackPolicy } from '../domain/services/FallbackPolicy.js';
import { logger } from '../../../logger.js';

/**
 * ContainerRuntimeManager — the CRM orchestration API.
 *
 * One interface for every consumer (sparks, browser, terminal, MCP, desktop).
 * The manager picks the best engine by capability, applies fallback chains,
 * and monitors health. Zero hardcoded engine names — engines are discovered
 * through IEngineRegistry.
 */
export class ContainerRuntimeManager implements IContainerRuntimeManager {
  private readonly registry: IEngineRegistry;
  private readonly selector: IEngineSelector;
  private readonly monitor: IHealthMonitor;
  private readonly fallback: FallbackPolicy;
  private readonly activeContainers = new Map<string, ContainerHandle>();

  constructor(
    registry: IEngineRegistry,
    selector: IEngineSelector,
    monitor: IHealthMonitor,
  ) {
    this.registry = registry;
    this.selector = selector;
    this.monitor = monitor;

    // Build fallback policy metadata from registered engines
    const engineMeta = registry.getAll().map((e) => ({
      name: e.name,
      capabilities: {
        desktop: e.capabilities.desktop,
        rootless: e.capabilities.rootless,
      },
    }));
    this.fallback = new FallbackPolicy(engineMeta);
  }

  async create(
    spec: ContainerSpec,
    preferences?: EnginePreferences,
  ): Promise<ContainerHandle> {
    // Determine required capabilities from spec
    const requiredDesktop =
      spec.network?.type === 'vnc' ||
      Boolean(spec.volumes?.some((v) => v.type === 'secret'));

    const chain = this.fallback.computeChain(requiredDesktop, {
      preferDesktop: preferences?.preferDesktop,
      preferRootless: preferences?.preferRootless,
      preferNoDaemon: preferences?.preferNoDaemon,
      exclude: preferences?.exclude,
    });

    if (chain.length === 0) {
      throw new Error(
        '[ContainerRuntimeManager] No container engines registered. ' +
          'Register at least one engine before creating containers.',
      );
    }

    let lastError: unknown = null;

    for (const engineName of chain) {
      const engine = this.registry.get(engineName);
      if (!engine) continue;

      try {
        const available = await engine.isAvailable();
        if (!available) continue;

        const handle = await engine.create(spec);
        this.activeContainers.set(handle.id, handle);
        this.monitor.registerContainer(handle);
        return handle;
      } catch (error: unknown) {
        lastError = error;
        // Try next engine in chain — no rigid fallback, no silent degradation
        continue;
      }
    }

    const detail = lastError
      ? lastError instanceof Error
        ? lastError.message
        : String(lastError)
      : 'unknown error';

    throw new Error(
      `[ContainerRuntimeManager] Failed to create container on any available engine. ` +
        `Tried chain: ${chain.join(' -> ')}. Last error: ${detail}`,
    );
  }

  async exec(
    handle: ContainerHandle,
    request: ExecRequest,
  ): Promise<ExecResult> {
    const engine = this.registry.get(handle.engine);
    if (!engine) {
      throw new Error(
        `[ContainerRuntimeManager] Engine "${handle.engine}" not registered for container ${handle.id}.`,
      );
    }

    return engine.exec(handle, request);
  }

  async remove(handle: ContainerHandle): Promise<void> {
    const engine = this.registry.get(handle.engine);
    if (!engine) {
      throw new Error(
        `[ContainerRuntimeManager] Engine "${handle.engine}" not registered for container ${handle.id}.`,
      );
    }

    await engine.remove(handle);
    this.activeContainers.delete(handle.id);
    this.monitor.unregisterContainer(handle.id);
  }

  async listEngines(): Promise<readonly EngineStatus[]> {
    const engines = this.registry.getAll();
    const available = await this.registry.listAvailable();
    const availableNames = new Set(available.map((e) => e.name));

    return engines.map((engine) => ({
      name: engine.name,
      available: availableNames.has(engine.name),
      capabilities: {
        exec: engine.capabilities.exec,
        attach: engine.capabilities.attach ?? false,
        snapshot: engine.capabilities.snapshot ?? false,
        desktop: engine.capabilities.desktop,
        rootless: engine.capabilities.rootless,
      },
    }));
  }

  /**
   * Lists registered engines synchronously (without checking availability).
   * Useful for synchronous contexts such as health checks and introspection.
   */
  listEnginesSync(): readonly { name: string; capabilities: EngineCapabilities }[] {
    return this.registry.getAll().map((engine) => ({
      name: engine.name,
      capabilities: engine.capabilities,
    }));
  }

  async listContainers(): Promise<readonly ContainerHandle[]> {
    return Array.from(this.activeContainers.values());
  }

  async health(): Promise<ManagerHealth> {
    const engineStatuses = await this.listEngines();
    const containers = await this.listContainers();
    const checkResults = await this.monitor.checkAll();

    const healthyEngines = engineStatuses.filter((e) => e.available).length;
    const totalEngines = engineStatuses.length;
    const healthy = healthyEngines > 0 && checkResults.every((r) => r.healthy);

    return {
      healthy,
      engines: engineStatuses,
      activeContainers: containers.length,
      message: healthyEngines === 0
        ? 'No container engines available'
        : healthyEngines < totalEngines
          ? `${healthyEngines}/${totalEngines} engines available`
          : 'All engines healthy',
    };
  }

  async shutdown(): Promise<void> {
    // Remove all active containers
    for (const handle of Array.from(this.activeContainers.values())) {
      try {
        await this.remove(handle);
      } catch (error) { logger.debug('Best-effort cleanup; never throw during shutdown', error); }
    }
    this.monitor.stopMonitoring();
  }
}
