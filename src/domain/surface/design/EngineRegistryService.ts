import type {
  EngineContext,
  EngineManifest,
  EngineRegistration,
  EngineRegistryQuery,
  EngineRegistrySnapshot,
  PreviewRuntimeAdapter,
  PreviewRuntimeKind,
} from '../../../contracts/design/EngineRegistryContract.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

type RegisteredEngine = {
  readonly manifest: EngineManifest;
  readonly factory: NonNullable<EngineRegistration['factory']>;
};

/**
 * Universal engine registry: the socket where any preview or execution
 * engine plugs in. Built-in engines register at bootstrap; the user or the
 * agent can register new engines at runtime by providing a manifest and a
 * driver factory. The registry is agnostic to the engine's internal
 * technology — it only enforces the contract and the security policy.
 */
export class EngineRegistryService {
  private readonly engines = new Map<string, EngineRegistration>();

  /**
   * Registers an engine. If an engine with the same id is already
   * registered, it is replaced (hot-swap semantics).
   */
  public register(registration: EngineRegistration): void {
    const { manifest } = registration;
    if (!manifest.id || !manifest.kind) {
      throw new Error('Engine registration requires a manifest with id and kind.');
    }
    if (this.engines.has(manifest.id)) {
      logger.warn('[EngineRegistry] Replacing existing engine registration', {
        engineId: manifest.id,
      });
    }
    this.engines.set(manifest.id, registration);
  }

  public unregister(engineId: string): boolean {
    return this.engines.delete(engineId);
  }

  public has(engineId: string): boolean {
    return this.engines.has(engineId);
  }

  public getManifest(engineId: string): EngineManifest | null {
    const registration = this.engines.get(engineId);
    return registration ? registration.manifest : null;
  }

  public listEngines(): readonly EngineManifest[] {
    return Array.from(this.engines.values()).map((r) => r.manifest);
  }

  public listByKind(kind: PreviewRuntimeKind): readonly EngineManifest[] {
    return this.listEngines().filter((m) => m.kind === kind);
  }

  /**
   * Creates a preview runtime adapter for the given engine id. The engine
   * must be registered before calling this method. The factory receives the
   * engine context (session, locale) so the adapter can prepare itself.
   */
  public createAdapter(
    engineId: string,
    context: EngineContext,
  ): PreviewRuntimeAdapter {
    const registration = this.engines.get(engineId);
    if (!registration) {
      throw new Error(`Engine "${engineId}" is not registered in the engine registry.`);
    }
    if (!registration.factory) {
      throw new Error(`Engine "${engineId}" has no driver factory registered.`);
    }
    return registration.factory(context);
  }

  public snapshot(): EngineRegistrySnapshot {
    return {
      engines: this.listEngines(),
      total: this.engines.size,
    };
  }
}
