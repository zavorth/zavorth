/**
 * Fabric circuit breaker — per provider::adapter resilience.
 *
 * The Fabric indexes adapters across every modality; this breaker tracks
 * their health so a degraded provider is skipped instead of absorbing
 * traffic and burning caller time. States:
 *
 * - CLOSED: traffic flows; consecutive transient failures are counted.
 * - OPEN: entered when the threshold is reached; attempts are rejected
 *   immediately, so callers never wait on a provider that is clearly down.
 * - HALF_OPEN: after `openMs`, a bounded number of probe trials are
 *   allowed; one success closes the circuit, one failure re-opens it.
 *
 * Not to be confused with ProviderHotPathCircuitBreaker, which keeps
 * serving the LLM hot path untouched. This breaker adds what the Fabric
 * needed: injectable clock (deterministic tests), provider::adapter keys,
 * trial tokens that are actually consumed, consecutive-failure semantics,
 * and transition telemetry.
 *
 * Only transient failures count — schema and validation errors are the
 * caller's problem, not the provider's.
 */

import { isTransientProviderFailure } from '../llm/ProviderHotPathCircuitBreaker.js';
import type {
  FabricCircuitState,
  FabricCircuitTransitionReason,
  FabricResilienceTelemetry,
} from './FabricResilienceTelemetry.js';

export type { FabricCircuitState } from './FabricResilienceTelemetry.js';

export interface FabricCircuitSnapshot {
  key: string;
  providerId: string;
  adapterId: string;
  state: FabricCircuitState;
  consecutiveFailures: number;
  openedAt: number | null;
  halfOpenRemaining: number;
}

export interface FabricCircuitBreakerOptions {
  /** Consecutive transient failures that open the circuit; defaults to 3. */
  failureThreshold?: number;
  /** Time the circuit stays OPEN before half-open probes; defaults to 60s. */
  openMs?: number;
  /** Probe trials allowed while HALF_OPEN; defaults to 1. */
  halfOpenTrials?: number;
  /** Injectable clock (epoch ms); defaults to Date.now. */
  now?: () => number;
  telemetry?: FabricResilienceTelemetry;
  isTransient?: (error: unknown) => boolean;
}

interface BreakerEntry {
  providerId: string;
  adapterId: string;
  state: FabricCircuitState;
  consecutiveFailures: number;
  openedAt: number | null;
  halfOpenRemaining: number;
}

function readEnvPositiveInt(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

export class FabricCircuitBreaker {
  private static instance: FabricCircuitBreaker | null = null;

  private readonly entries = new Map<string, BreakerEntry>();
  private readonly failureThreshold: number;
  private readonly openMs: number;
  private readonly halfOpenTrials: number;
  private readonly now: () => number;
  private readonly telemetry?: FabricResilienceTelemetry;
  private readonly isTransient: (error: unknown) => boolean;

  constructor(options: FabricCircuitBreakerOptions = {}) {
    this.failureThreshold =
      options.failureThreshold ?? readEnvPositiveInt('ZAVORTH_FABRIC_CB_FAILURE_THRESHOLD', 3);
    this.openMs = options.openMs ?? readEnvPositiveInt('ZAVORTH_FABRIC_CB_OPEN_MS', 60_000);
    this.halfOpenTrials =
      options.halfOpenTrials ?? readEnvPositiveInt('ZAVORTH_FABRIC_CB_HALF_OPEN_TRIALS', 1);
    this.now = options.now ?? (() => Date.now());
    this.telemetry = options.telemetry;
    this.isTransient = options.isTransient ?? isTransientProviderFailure;
  }

  /**
   * Process-wide breaker used by the Fabric resilience runtime. Options
   * apply only at first creation, mirroring the hot-path singleton pattern
   * (ProviderHotPathCircuitBreaker.getInstance).
   */
  public static getInstance(options?: FabricCircuitBreakerOptions): FabricCircuitBreaker {
    if (!this.instance) {
      this.instance = new FabricCircuitBreaker(options);
    }
    return this.instance;
  }

  /** Drops the singleton so the next `getInstance` builds a fresh breaker. */
  public static resetInstanceForTests(): void {
    this.instance = null;
  }

  public key(providerId: string, adapterId: string): string {
    return `${normalize(providerId)}::${normalize(adapterId)}`;
  }

  /** Read-only check; lazily moves OPEN to HALF_OPEN once the window elapsed. */
  public canAttempt(providerId: string, adapterId: string): boolean {
    const entry = this.entryFor(providerId, adapterId);
    this.refreshOpenWindow(entry);
    if (entry.state === 'CLOSED') {
      return true;
    }
    if (entry.state === 'OPEN') {
      return false;
    }
    return entry.halfOpenRemaining > 0;
  }

  /**
   * Check-and-consume: like `canAttempt`, but a HALF_OPEN probe consumes one
   * trial token. Use this on the execution path.
   */
  public acquire(providerId: string, adapterId: string): boolean {
    const entry = this.entryFor(providerId, adapterId);
    this.refreshOpenWindow(entry);
    if (entry.state === 'CLOSED') {
      return true;
    }
    if (entry.state === 'OPEN' || entry.halfOpenRemaining <= 0) {
      return false;
    }
    entry.halfOpenRemaining -= 1;
    return true;
  }

  public recordSuccess(providerId: string, adapterId: string): void {
    const entry = this.entryFor(providerId, adapterId);
    const previous = entry.state;
    if (previous === 'CLOSED') {
      entry.consecutiveFailures = 0;
      return;
    }
    entry.state = 'CLOSED';
    entry.consecutiveFailures = 0;
    entry.openedAt = null;
    entry.halfOpenRemaining = 0;
    this.publishTransition(
      entry,
      previous,
      'CLOSED',
      previous === 'HALF_OPEN' ? 'half_open_success' : 'success_reported',
    );
  }

  public recordFailure(providerId: string, adapterId: string, error?: unknown): void {
    if (!this.isTransient(error)) {
      return;
    }
    const entry = this.entryFor(providerId, adapterId);
    this.refreshOpenWindow(entry);

    if (entry.state === 'HALF_OPEN') {
      entry.state = 'OPEN';
      entry.openedAt = this.now();
      entry.halfOpenRemaining = 0;
      this.publishTransition(entry, 'HALF_OPEN', 'OPEN', 'half_open_failure');
      return;
    }

    if (entry.state === 'OPEN') {
      // A straggler failure extends the window; nothing else to do.
      entry.openedAt = this.now();
      return;
    }

    entry.consecutiveFailures += 1;
    if (entry.consecutiveFailures >= this.failureThreshold) {
      entry.state = 'OPEN';
      entry.openedAt = this.now();
      entry.halfOpenRemaining = 0;
      this.publishTransition(entry, 'CLOSED', 'OPEN', 'threshold_reached');
    }
  }

  public snapshot(providerId: string, adapterId: string): FabricCircuitSnapshot | null {
    const key = this.key(providerId, adapterId);
    const entry = this.entries.get(key);
    if (!entry) {
      return null;
    }
    this.refreshOpenWindow(entry);
    return this.toSnapshot(key, entry);
  }

  public snapshots(): FabricCircuitSnapshot[] {
    return Array.from(this.entries.entries()).map(([key, entry]) => {
      this.refreshOpenWindow(entry);
      return this.toSnapshot(key, entry);
    });
  }

  /**
   * Manual reset: `reset(providerId, adapterId)` closes a single circuit;
   * calling it with no arguments clears every tracked circuit.
   */
  public reset(providerId?: string, adapterId?: string): void {
    if (providerId === undefined || adapterId === undefined) {
      this.entries.clear();
      return;
    }
    const key = this.key(providerId, adapterId);
    const entry = this.entries.get(key);
    if (!entry || entry.state === 'CLOSED') {
      return;
    }
    const previous = entry.state;
    entry.state = 'CLOSED';
    entry.consecutiveFailures = 0;
    entry.openedAt = null;
    entry.halfOpenRemaining = 0;
    this.publishTransition(entry, previous, 'CLOSED', 'manual_reset');
  }

  private entryFor(providerId: string, adapterId: string): BreakerEntry {
    const key = this.key(providerId, adapterId);
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        providerId: normalize(providerId),
        adapterId: normalize(adapterId),
        state: 'CLOSED',
        consecutiveFailures: 0,
        openedAt: null,
        halfOpenRemaining: 0,
      };
      this.entries.set(key, entry);
    }
    return entry;
  }

  private refreshOpenWindow(entry: BreakerEntry): void {
    if (entry.state !== 'OPEN' || entry.openedAt === null) {
      return;
    }
    if (this.now() - entry.openedAt < this.openMs) {
      return;
    }
    entry.state = 'HALF_OPEN';
    entry.halfOpenRemaining = this.halfOpenTrials;
    this.publishTransition(entry, 'OPEN', 'HALF_OPEN', 'open_window_elapsed');
  }

  private toSnapshot(key: string, entry: BreakerEntry): FabricCircuitSnapshot {
    return {
      key,
      providerId: entry.providerId,
      adapterId: entry.adapterId,
      state: entry.state,
      consecutiveFailures: entry.consecutiveFailures,
      openedAt: entry.openedAt,
      halfOpenRemaining: entry.halfOpenRemaining,
    };
  }

  private publishTransition(
    entry: BreakerEntry,
    from: FabricCircuitState,
    to: FabricCircuitState,
    reason: FabricCircuitTransitionReason,
  ): void {
    this.telemetry?.record({
      type: 'circuit.transition',
      key: this.key(entry.providerId, entry.adapterId),
      providerId: entry.providerId,
      adapterId: entry.adapterId,
      from,
      to,
      reason,
      consecutiveFailures: entry.consecutiveFailures,
    });
  }
}

function normalize(value: string): string {
  return String(value || '').trim().toLowerCase();
}
