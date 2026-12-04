import type { IsolationPlaneKind } from './IsolationPlaneKind.js';
import type { IIsolationRuntimeAdapter } from './IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from './IsolationMountSpec.js';

/**
 * Result of an isolation probe.
 */
export interface IsolationProbeResult {
  /** The isolation kind that was probed. */
  kind: IsolationPlaneKind;
  /** Whether the probe passed. */
  healthy: boolean;
  /** Human-readable status message. */
  status: string;
  /** Detailed probe metadata. */
  metadata: Record<string, unknown>;
  /** Timestamp of the probe. */
  probedAt: string;
  /** Duration of the probe in milliseconds. */
  durationMs: number;
}

/**
 * Probe configuration for a specific isolation kind.
 */
export interface IsolationProbeConfig {
  /** The isolation kind this probe is for. */
  kind: IsolationPlaneKind;
  /** Maximum time to wait for probe completion (ms). */
  timeoutMs: number;
  /** Whether this probe is required for eligibility. */
  required: boolean;
  /** Custom probe function. If not provided, uses adapter.isAvailable(). */
  probeFn?: (adapter: IIsolationRuntimeAdapter, spec: IsolationMountSpec) => Promise<IsolationProbeResult>;
}

/**
 * Default probe configurations for each isolation kind.
 */
export const DEFAULT_ISOLATION_PROBES: IsolationProbeConfig[] = [
  {
    kind: 'process-direct',
    timeoutMs: 1000,
    required: true,
  },
  {
    kind: 'process-jailed',
    timeoutMs: 2000,
    required: true,
  },
  {
    kind: 'container-docker',
    timeoutMs: 10000,
    required: true,
    probeFn: async (adapter, spec) => {
      const start = Date.now();
      try {
        const available = await adapter.isAvailable();
        if (!available) {
          return {
            kind: 'container-docker',
            healthy: false,
            status: 'Docker daemon not available',
            metadata: { daemonReachable: false },
            probedAt: new Date().toISOString(),
            durationMs: Date.now() - start,
          };
        }
        // Try a lightweight docker command to verify full functionality
        const { execFile } = await import('node:child_process');
        const { promisify } = await import('node:util');
        const execFileAsync = promisify(execFile);
        await execFileAsync('docker', ['version', '--format', 'json'], { timeout: 5000 });
        return {
          kind: 'container-docker',
          healthy: true,
          status: 'Docker daemon reachable and responsive',
          metadata: { daemonReachable: true },
          probedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
        };
      } catch (error) {
        return {
          kind: 'container-docker',
          healthy: false,
          status: `Docker probe failed: ${error instanceof Error ? error.message : String(error)}`,
          metadata: { daemonReachable: false, error: String(error) },
          probedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
        };
      }
    },
  },
  {
    kind: 'wsl-subsystem',
    timeoutMs: 5000,
    required: true,
    probeFn: async (adapter, spec) => {
      const start = Date.now();
      try {
        const available = await adapter.isAvailable();
        if (!available) {
          return {
            kind: 'wsl-subsystem',
            healthy: false,
            status: 'WSL not available',
            metadata: { wslAvailable: false },
            probedAt: new Date().toISOString(),
            durationMs: Date.now() - start,
          };
        }
        const { execFile } = await import('node:child_process');
        const { promisify } = await import('node:util');
        const execFileAsync = promisify(execFile);
        await execFileAsync('wsl', ['--list', '--running'], { timeout: 3000 });
        return {
          kind: 'wsl-subsystem',
          healthy: true,
          status: 'WSL subsystem available',
          metadata: { wslAvailable: true },
          probedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
        };
      } catch (error) {
        return {
          kind: 'wsl-subsystem',
          healthy: false,
          status: `WSL probe failed: ${error instanceof Error ? error.message : String(error)}`,
          metadata: { wslAvailable: false, error: String(error) },
          probedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
        };
      }
    },
  },
  {
    kind: 'microvm',
    timeoutMs: 15000,
    required: true,
    probeFn: async (adapter, spec) => {
      const start = Date.now();
      try {
        const available = await adapter.isAvailable();
        if (!available) {
          return {
            kind: 'microvm',
            healthy: false,
            status: 'Firecracker microVM not available',
            metadata: { firecrackerAvailable: false },
            probedAt: new Date().toISOString(),
            durationMs: Date.now() - start,
          };
        }
        // Try to verify Firecracker binary
        const { execFile } = await import('node:child_process');
        const { promisify } = await import('node:util');
        const execFileAsync = promisify(execFile);
        await execFileAsync('firecracker', ['--version'], { timeout: 5000 });
        return {
          kind: 'microvm',
          healthy: true,
          status: 'Firecracker microVM available',
          metadata: { firecrackerAvailable: true },
          probedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
        };
      } catch (error) {
        return {
          kind: 'microvm',
          healthy: false,
          status: `Firecracker probe failed: ${error instanceof Error ? error.message : String(error)}`,
          metadata: { firecrackerAvailable: false, error: String(error) },
          probedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
        };
      }
    },
  },
  {
    kind: 'wasm-sandbox',
    timeoutMs: 3000,
    required: true,
  },
];

export interface IsolationProbeServiceOptions {
  /** Custom probe configurations. */
  probes?: IsolationProbeConfig[];
  /** Default timeout for probes without explicit timeout. */
  defaultTimeoutMs?: number;
}

/**
 * IsolationProbeService runs runtime validation probes for isolation backends.
 * Goes beyond static isAvailable() checks to validate actual runtime readiness.
 */
export class IsolationProbeService {
  private readonly probes: Map<IsolationPlaneKind, IsolationProbeConfig>;
  private readonly defaultTimeoutMs: number;

  constructor(options: IsolationProbeServiceOptions = {}) {
    this.probes = new Map();
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 5000;

    const allProbes = options.probes ?? DEFAULT_ISOLATION_PROBES;
    for (const probe of allProbes) {
      this.probes.set(probe.kind, probe);
    }
  }

  /**
   * Runs a probe for a specific isolation kind.
   */
  public async probe(
    kind: IsolationPlaneKind,
    adapter: IIsolationRuntimeAdapter,
    spec: IsolationMountSpec,
  ): Promise<IsolationProbeResult> {
    const config = this.probes.get(kind);
    if (!config) {
      // Fallback to basic isAvailable check
      const start = Date.now();
      try {
        const available = await adapter.isAvailable();
        return {
          kind,
          healthy: available,
          status: available ? 'Basic availability check passed' : 'Adapter reports unavailable',
          metadata: { fallback: true },
          probedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
        };
      } catch (error) {
        return {
          kind,
          healthy: false,
          status: `Probe error: ${error instanceof Error ? error.message : String(error)}`,
          metadata: { fallback: true, error: String(error) },
          probedAt: new Date().toISOString(),
          durationMs: Date.now() - start,
        };
      }
    }

    const timeoutMs = config.timeoutMs ?? this.defaultTimeoutMs;
    const start = Date.now();

    try {
      const probePromise = config.probeFn
        ? config.probeFn(adapter, spec)
        : adapter.isAvailable().then((available) => ({
            kind,
            healthy: available,
            status: available ? 'Available' : 'Unavailable',
            metadata: { basicCheck: true },
            probedAt: new Date().toISOString(),
            durationMs: 0, // will be overwritten
          }));

      const result = await Promise.race([
        probePromise,
        new Promise<IsolationProbeResult>((_, reject) =>
          setTimeout(() => reject(new Error(`Probe timeout after ${timeoutMs}ms`)), timeoutMs),
        ),
      ]);

      return {
        ...result,
        durationMs: Date.now() - start,
      };
    } catch (error) {
      return {
        kind,
        healthy: false,
        status: `Probe failed: ${error instanceof Error ? error.message : String(error)}`,
        metadata: { error: String(error), timeoutMs },
        probedAt: new Date().toISOString(),
        durationMs: Date.now() - start,
      };
    }
  }

  /**
   * Runs probes for all registered isolation kinds.
   */
  public async probeAll(
    adapters: Map<IsolationPlaneKind, IIsolationRuntimeAdapter>,
    spec: IsolationMountSpec,
  ): Promise<IsolationProbeResult[]> {
    const results: IsolationProbeResult[] = [];

    for (const [kind, adapter] of Array.from(adapters.entries())) {
      const result = await this.probe(kind, adapter, spec);
      results.push(result);
    }

    return results;
  }

  /**
   * Runs probes only for required kinds.
   */
  public async probeRequired(
    adapters: Map<IsolationPlaneKind, IIsolationRuntimeAdapter>,
    spec: IsolationMountSpec,
  ): Promise<IsolationProbeResult[]> {
    const results: IsolationProbeResult[] = [];

    for (const [kind, config] of Array.from(this.probes.entries())) {
      if (config.required) {
        const adapter = adapters.get(kind);
        if (adapter) {
          const result = await this.probe(kind, adapter, spec);
          results.push(result);
        } else {
          results.push({
            kind,
            healthy: false,
            status: 'No adapter registered for required kind',
            metadata: { missingAdapter: true },
            probedAt: new Date().toISOString(),
            durationMs: 0,
          });
        }
      }
    }

    return results;
  }

  /**
   * Gets the probe configuration for a kind.
   */
  public getProbeConfig(kind: IsolationPlaneKind): IsolationProbeConfig | undefined {
    return this.probes.get(kind);
  }

  /**
   * Lists all registered probe kinds.
   */
  public listProbeKinds(): IsolationPlaneKind[] {
    return Array.from(this.probes.keys());
  }
}