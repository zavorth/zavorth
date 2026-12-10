import type { IContainerEngine } from '../domain/ports/IContainerEngine.js';
import type {
  IEngineRegistry,
  ContainerHandle,
} from '../domain/ports/index.js';
import { logger } from '../../../logger.js';

/**
 * EngineRegistryService — pluggable engine catalogue.
 * Engines self-register at bootstrap; consumers query the registry, never a
 * concrete class. Zero hardcoded engine names here.
 */
export class EngineRegistryService implements IEngineRegistry {
  private readonly engines = new Map<string, IContainerEngine>();

  register(engine: IContainerEngine): void {
    if (this.engines.has(engine.name)) {
      throw new Error(
        `[EngineRegistryService] Engine "${engine.name}" is already registered.`,
      );
    }
    this.engines.set(engine.name, engine);
  }

  get(name: string): IContainerEngine | null {
    return this.engines.get(name) ?? null;
  }

  getAll(): readonly IContainerEngine[] {
    return Array.from(this.engines.values());
  }

  resolve(nameOrCapability: string): IContainerEngine | null {
    // Exact name match first
    const byName = this.engines.get(nameOrCapability);
    if (byName) return byName;

    // Capability substring match (e.g. "desktop", "rootless", "exec")
    const lower = nameOrCapability.toLowerCase();
    for (const [name, engine] of this.engines) {
      if (name.toLowerCase().includes(lower)) return engine;
    }
    return null;
  }

  async listAvailable(): Promise<readonly IContainerEngine[]> {
    const available: IContainerEngine[] = [];
    for (const engine of this.engines.values()) {
      try {
        if (await engine.isAvailable()) {
          available.push(engine);
        }
      } catch (error) { logger.debug('Engine unavailable — skip silently', error); }
    }
    return available;
  }
}
