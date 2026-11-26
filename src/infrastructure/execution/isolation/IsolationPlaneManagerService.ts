import type { IsolationPlaneKind } from '../../../domain/execution/isolation/IsolationPlaneKind.js';
import type {
  IIsolationRuntimeAdapter,
  IsolatedExecutionInput,
  IsolationHandle,
} from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../domain/execution/isolation/IsolationMountSpec.js';
import type { IsolatedExecutionReceipt } from '../../../domain/execution/isolation/IsolatedExecutionReceipt.js';
import { parseIsolatedExecutionReceipt } from '../../../domain/execution/isolation/IsolatedExecutionReceipt.js';
import type { IsolationEligibilityService, IsolationEligibilityInput, IsolationEligibilityResult } from '../../../domain/execution/isolation/IsolationEligibilityService.js';
import type { IsolationProbeService, IsolationProbeResult } from '../../../domain/execution/isolation/IsolationProbeService.js';

export interface IsolationPreparation {
  readonly handle: IsolationHandle;
  /** Set when a required mode was unavailable and policy allowed degradation. */
  readonly degradedFrom: IsolationPlaneKind | null;
  readonly reason: string;
  /** Eligibility evaluation result if eligibility service was used. */
  readonly eligibility?: IsolationEligibilityResult;
  /** Probe results if probe service was used. */
  readonly probes?: IsolationProbeResult[];
}

export interface IsolationPlaneManagerRuntime {
  /** Grace window before the hard kill during teardown (default 3s). */
  readonly gracefulTeardownTimeoutMs?: number;
  /** Optional eligibility service for isolation kind evaluation. */
  readonly eligibilityService?: IsolationEligibilityService;
  /** Optional probe service for runtime validation. */
  readonly probeService?: IsolationProbeService;
}

export interface PrepareOptions {
  /**
   * Explicitly allowed degradation target. Absent means fail-closed: an
   * unavailable required mode is a loud error, never a silent downgrade.
   */
  readonly allowDegradationTo?: IsolationPlaneKind | null;
  /** Eligibility input for evaluating isolation kind suitability. */
  readonly eligibilityInput?: IsolationEligibilityInput;
  /** Whether to run probes before preparation (default: false). */
  readonly runProbes?: boolean;
}

/**
 * IsolationPlaneManagerService (Phase P1.d) — the lifecycle owner.
 *
 * Pluggable registry of IIsolationRuntimeAdapter implementations: a new
 * isolation technology is a new adapter, never a core change. Enforces the
 * rigorous teardown protocol (graceful release, bounded by the grace
 * window, then the technology's hard kill — SIGKILL / docker rm -f /
 * taskkill /T /F) so no zombie process, orphaned container or held port
 * survives a teardown; validates adapter receipts fail-closed; and treats
 * an unavailable required mode as a loud failure unless the caller's
 * policy explicitly allows degradation to a declared target.
 */
export class IsolationPlaneManagerService {
  private readonly adapters = new Map<IsolationPlaneKind, IIsolationRuntimeAdapter>();
  private readonly liveHandles = new Set<string>();
  private readonly gracefulTeardownTimeoutMs: number;
  readonly runtime: IsolationPlaneManagerRuntime;

  constructor(runtime: IsolationPlaneManagerRuntime = {}) {
    if (
      runtime.gracefulTeardownTimeoutMs !== undefined &&
      (!Number.isFinite(runtime.gracefulTeardownTimeoutMs) || runtime.gracefulTeardownTimeoutMs <= 0)
    ) {
      throw new Error('isolation teardown grace window must be a positive number of milliseconds');
    }
    this.gracefulTeardownTimeoutMs = runtime.gracefulTeardownTimeoutMs ?? 3_000;
    this.runtime = runtime;
  }

  /** Registers an adapter; a duplicate kind is rejected fail-closed. */
  public register(adapter: IIsolationRuntimeAdapter): void {
    if (this.adapters.has(adapter.kind)) {
      throw new Error(
        `[IsolationPlaneManagerService] isolation adapter '${adapter.kind}' is already registered; unregister it first.`,
      );
    }
    this.adapters.set(adapter.kind, adapter);
  }

  public unregister(kind: IsolationPlaneKind): boolean {
    return this.adapters.delete(kind);
  }

  public resolve(kind: IsolationPlaneKind): IIsolationRuntimeAdapter | null {
    return this.adapters.get(kind) ?? null;
  }

  /** Deterministic listing in registration order. */
  public listKinds(): IsolationPlaneKind[] {
    return Array.from(this.adapters.keys());
  }

  public get size(): number {
    return this.adapters.size;
  }

  /**
   * Prepares an isolated runtime for the required kind. Fail-closed when
   * the required adapter is missing or unavailable — unless the caller's
   * policy explicitly allows degradation to a target that IS available.
   *
   * If eligibilityService is configured, evaluates eligibility before preparation.
   * If probeService is configured and runProbes is true, runs runtime probes.
   */
  public async prepare(spec: IsolationMountSpec, options: PrepareOptions = {}): Promise<IsolationPreparation> {
    let eligibility: IsolationEligibilityResult | undefined;
    let probes: IsolationProbeResult[] | undefined;

    // Run eligibility evaluation if service is configured
    if (this.runtime.eligibilityService && options.eligibilityInput) {
      eligibility = this.runtime.eligibilityService.evaluate({
        ...options.eligibilityInput,
        requestedKind: options.eligibilityInput.requestedKind ?? spec.requiredKind,
      });

      if (!eligibility.eligible && !eligibility.effectiveKind) {
        throw new Error(
          `isolation eligibility failed for '${spec.requiredKind}': ${eligibility.blockers.join('; ')}; fail-closed`,
        );
      }

      // If eligibility suggests a different effective kind, use it
      if (eligibility.effectiveKind && eligibility.effectiveKind !== spec.requiredKind) {
        spec = { ...spec, requiredKind: eligibility.effectiveKind };
      }
    }

    // Run probes if service is configured and requested
    if (this.runtime.probeService && options.runProbes) {
      probes = await this.runtime.probeService.probeAll(this.adapters, spec);
      const requiredProbeFailed = probes.some(
        (p) => !p.healthy && this.runtime.probeService!.getProbeConfig(p.kind)?.required,
      );
      if (requiredProbeFailed) {
        const failed = probes.filter((p) => !p.healthy).map((p) => `${p.kind}: ${p.status}`).join('; ');
        throw new Error(`required isolation probes failed: ${failed}; fail-closed`);
      }
    }

    // Use effective kind from eligibility or original spec
    const targetKind = eligibility?.effectiveKind ?? spec.requiredKind;
    const adapter = this.resolve(targetKind);

    if (adapter && (await adapter.isAvailable())) {
      const handle = await adapter.prepare(spec);
      this.liveHandles.add(handle.handleId);
      // Update eligibility result with actual effective kind if it changed
      let finalEligibility = eligibility;
      if (eligibility && targetKind !== eligibility.evaluatedKind) {
        finalEligibility = {
          ...eligibility,
          effectiveKind: targetKind,
        };
      }
      return {
        handle,
        degradedFrom: eligibility?.degradationTarget ?? null,
        reason: eligibility
          ? `prepared '${targetKind}' isolation runtime (eligibility: ${eligibility.eligible ? 'eligible' : 'degraded'})`
          : `prepared '${targetKind}' isolation runtime`,
        eligibility: finalEligibility,
        probes,
      };
    }

    // Handle degradation
    const degradationTarget = options.allowDegradationTo ?? eligibility?.degradationTarget ?? null;
    if (degradationTarget && degradationTarget !== targetKind) {
      const degradeAdapter = this.resolve(degradationTarget);
      if (degradeAdapter && (await degradeAdapter.isAvailable())) {
        const handle = await degradeAdapter.prepare({ ...spec, requiredKind: degradationTarget });
        this.liveHandles.add(handle.handleId);
        // Update eligibility result to reflect actual degradation
        let finalEligibility = eligibility;
        if (eligibility) {
          finalEligibility = {
            ...eligibility,
            effectiveKind: degradationTarget,
            degradationTarget,
          };
        }
        return {
          handle,
          degradedFrom: targetKind,
          reason: `required '${targetKind}' isolation unavailable; degraded to '${degradationTarget}' per explicit policy`,
          eligibility: finalEligibility,
          probes,
        };
      }
      throw new Error(
        `isolation plane '${targetKind}' is unavailable and degradation target '${degradationTarget}' is not available either; fail-closed`,
      );
    }

    throw new Error(
      `isolation plane '${targetKind}' is not available; fail-closed (no degradation allowed by policy)`,
    );
  }

  /** Executes inside a live handle, validating the adapter receipt fail-closed. */
  public async execute(
    handle: IsolationHandle,
    invocation: IsolatedExecutionInput,
  ): Promise<IsolatedExecutionReceipt> {
    if (!this.liveHandles.has(handle.handleId)) {
      throw new Error(`unknown isolation handle '${handle.handleId}'; fail-closed`);
    }
    const adapter = this.resolve(handle.kind);
    if (!adapter) {
      throw new Error(`isolation adapter for '${handle.kind}' is not registered; fail-closed`);
    }
    const receipt = await adapter.execute(handle, invocation);
    const parsed = parseIsolatedExecutionReceipt(receipt);
    if (!parsed) {
      throw new Error(`adapter '${handle.kind}' returned an invalid execution receipt; fail-closed`);
    }
    return parsed;
  }

  /**
   * Rigorous teardown: graceful release bounded by the grace window, then
   * the technology's hard kill. A graceful attempt that hangs or fails
   * escalates to force; a failed force propagates LOUD — zero silent
   * orphans.
   */
  public async teardown(handle: IsolationHandle): Promise<void> {
    if (!this.liveHandles.has(handle.handleId)) {
      throw new Error(`unknown isolation handle '${handle.handleId}'; fail-closed`);
    }
    // Remove first so a re-entrant teardown can never double-kill.
    this.liveHandles.delete(handle.handleId);
    const adapter = this.resolve(handle.kind);
    if (!adapter) {
      throw new Error(`isolation adapter for '${handle.kind}' is not registered; fail-closed`);
    }
    try {
      await this.withTimeout(
        () => adapter.teardown(handle, false),
        this.gracefulTeardownTimeoutMs,
        `graceful teardown of '${handle.kind}'`,
      );
    } catch {
      await adapter.teardown(handle, true);
    }
  }

  private async withTimeout<T>(fn: () => Promise<T>, timeoutMs: number, label: string): Promise<T> {
    const attempt = fn();
    void attempt.catch(() => {
      // Swallow the losing lane's late rejection; the race verdict governs.
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        attempt,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
