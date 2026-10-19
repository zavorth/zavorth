import type { IsolationPlaneKind } from '../../../domain/execution/isolation/IsolationPlaneKind.js';
import type { IIsolationRuntimeAdapter } from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';

/**
 * What an execution engine can physically enforce, reported honestly to the
 * capability armor. An engine that cannot cap memory reports memoryCap:
 * false — the arsenal never promises a boundary the engine does not own.
 */
export interface EngineCapabilityFlags {
  readonly networking: boolean;
  readonly memoryCap: boolean;
  readonly ephemeralFs: boolean;
  readonly gpu: boolean;
}

/** One registered execution engine: identity + honest capabilities + adapter. */
export interface ExecutionEngineDescriptor {
  readonly kind: IsolationPlaneKind;
  readonly label: string;
  readonly capabilities: EngineCapabilityFlags;
  readonly adapter: IIsolationRuntimeAdapter;
}

/**
 * ExecutionEngineRegistry (Phase P7.c) — the agnostic engine balcão. Any
 * execution technology (process, docker, podman, wasm, a user's private
 * sandbox) plugs in as a descriptor; the plane kind is the only contract.
 * Registration order is preference order: the FIRST engine registered for
 * a plane kind becomes that kind's preferred engine (user-declared engines
 * register before built-ins and therefore override them). Duplicate
 * kind::label pairs are rejected fail-closed.
 */
export class ExecutionEngineRegistry {
  private readonly engines = new Map<string, ExecutionEngineDescriptor>();

  public register(descriptor: ExecutionEngineDescriptor): void {
    const key = engineKey(descriptor.kind, descriptor.label);
    if (this.engines.has(key)) {
      throw new Error(`execution engine already registered: ${descriptor.kind}::${descriptor.label}`);
    }
    this.engines.set(key, descriptor);
  }

  /** The preferred (first registered) adapter for a plane kind, if any. */
  public resolve(kind: IsolationPlaneKind): IIsolationRuntimeAdapter | null {
    for (const engine of this.engines.values()) {
      if (engine.kind === kind) {
        return engine.adapter;
      }
    }
    return null;
  }

  /** One adapter per plane kind — registration order decides preference. */
  public preferredEngines(): readonly IIsolationRuntimeAdapter[] {
    const seen = new Set<IsolationPlaneKind>();
    const preferred: IIsolationRuntimeAdapter[] = [];
    for (const engine of this.engines.values()) {
      if (seen.has(engine.kind)) {
        continue;
      }
      seen.add(engine.kind);
      preferred.push(engine.adapter);
    }
    return preferred;
  }

  public listEngines(): readonly ExecutionEngineDescriptor[] {
    return [...this.engines.values()];
  }

  public describeEngine(kind: IsolationPlaneKind, label: string): ExecutionEngineDescriptor | null {
    return this.engines.get(engineKey(kind, label)) ?? null;
  }

  /** Engines that honestly claim a capability (e.g. memoryCap: true). */
  public queryByCapability(flag: keyof EngineCapabilityFlags): readonly ExecutionEngineDescriptor[] {
    return this.listEngines().filter((engine) => engine.capabilities[flag] === true);
  }
}

function engineKey(kind: IsolationPlaneKind, label: string): string {
  return `${String(kind)}::${String(label)}`;
}
