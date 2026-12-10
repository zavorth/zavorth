import type { DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveryCollectionResult } from '../../domain/external-agents/discovery/DiscoverySource.js';
import { collectFromDiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoverySourceKind } from '../../domain/external-agents/discovery/DiscoverySourceKind.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import {
  dedupeDiscoveredAgentCandidates,
  parseDiscoveredAgentCandidate,
} from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import type { CandidateDiscoveryBatch } from '../../domain/external-agents/discovery/CandidateDiscoveryBatch.js';
import { buildCandidateDiscoveryBatch } from '../../domain/external-agents/discovery/CandidateDiscoveryBatch.js';
import type { ExternalAgentDiscoveryCacheStore } from './ExternalAgentDiscoveryCacheStore.js';
import { logger } from '../../logger.js';

export const DEFAULT_DISCOVERY_SOURCE_TIMEOUT_MS = 15_000;

export interface DiscoverySourcePlan {
  readonly source: DiscoverySource;
  /**
   * Optional path+mtime anchor of the probe behind this source. A fresh
   * cache hit for the unchanged target skips the source entirely; a miss
   * (or stale/corrupt entry) re-probes and the first collected candidate
   * is cached as the representative of the target.
   */
  readonly probeTarget?: { readonly path: string; readonly mtimeMs: number };
}

export interface DiscoveryAggregationOutcome {
  readonly sourceKind: DiscoverySourceKind;
  readonly candidateCount: number;
  readonly servedFromCache: boolean;
  readonly warnings: readonly string[];
}

export interface DiscoveryAggregationResult {
  readonly batch: CandidateDiscoveryBatch;
  readonly warnings: readonly string[];
  readonly perSource: readonly DiscoveryAggregationOutcome[];
}

export interface DiscoveryAggregatorRuntime {
  readonly cacheStore?: ExternalAgentDiscoveryCacheStore;
  readonly now?: () => Date;
  readonly sourceTimeoutMs?: number;
}

interface PlanRunResult {
  readonly sourceKind: DiscoverySourceKind;
  readonly candidates: readonly DiscoveredAgentCandidate[];
  readonly servedFromCache: boolean;
  readonly warnings: readonly string[];
}

/**
 * Concurrent discovery engine (Phase P1.b.2).
 *
 * Races the configured sources with Promise.allSettled so one dead, slow or
 * contract-violating source degrades into warnings while the overall run
 * never aborts; merges the candidates deduplicating by SHA-256 fingerprint
 * (first source wins); and emits the single CandidateDiscoveryBatch that
 * feeds the one-call LLM triage of P1.b.3. Fresh cache hits for unchanged
 * path+mtime targets skip their sources entirely — identical binaries are
 * never re-probed.
 */
export class DiscoveryAggregatorService {
  private readonly cacheStore: ExternalAgentDiscoveryCacheStore | null;
  private readonly now: () => Date;
  private readonly sourceTimeoutMs: number;

  constructor(runtime: DiscoveryAggregatorRuntime = {}) {
    if (runtime.sourceTimeoutMs !== undefined && (!Number.isFinite(runtime.sourceTimeoutMs) || runtime.sourceTimeoutMs <= 0)) {
      throw new Error('discovery source timeout must be a positive number of milliseconds');
    }
    this.cacheStore = runtime.cacheStore ?? null;
    this.now = runtime.now ?? (() => new Date());
    this.sourceTimeoutMs = runtime.sourceTimeoutMs ?? DEFAULT_DISCOVERY_SOURCE_TIMEOUT_MS;
  }

  public async aggregate(plans: readonly DiscoverySourcePlan[]): Promise<DiscoveryAggregationResult> {
    const settledOutcomes = await Promise.allSettled(plans.map((plan) => this.runPlan(plan)));

    const perSource: DiscoveryAggregationOutcome[] = [];
    const merged: DiscoveredAgentCandidate[] = [];
    const warnings: string[] = [];

    settledOutcomes.forEach((settled, index) => {
      const plan = plans[index];
      if (!plan) {
        return;
      }
      if (settled.status === 'rejected') {
        const reason = settled.reason instanceof Error ? settled.reason.message : String(settled.reason);
        const outcome: DiscoveryAggregationOutcome = {
          sourceKind: plan.source.sourceKind,
          candidateCount: 0,
          servedFromCache: false,
          warnings: [`discovery source "${plan.source.sourceKind}" violated the fail-soft contract: ${reason}`],
        };
        perSource.push(outcome);
        warnings.push(...outcome.warnings);
        return;
      }
      const run = settled.value;
      const outcome: DiscoveryAggregationOutcome = {
        sourceKind: run.sourceKind,
        candidateCount: run.candidates.length,
        servedFromCache: run.servedFromCache,
        warnings: run.warnings,
      };
      perSource.push(outcome);
      warnings.push(...outcome.warnings);
      merged.push(...run.candidates);
    });

    const deduped = dedupeDiscoveredAgentCandidates(merged);
    const batch = buildCandidateDiscoveryBatch(deduped, { now: () => this.now() });
    return { batch, warnings, perSource };
  }

  private async runPlan(plan: DiscoverySourcePlan): Promise<PlanRunResult> {
    const sourceKind = plan.source.sourceKind;

    const cached = this.serveFromCache(plan);
    if (cached) {
      return cached;
    }

    const collected = await this.collectWithTimeout(plan.source);
    if (collected === null) {
      return {
        sourceKind,
        candidates: [],
        servedFromCache: false,
        warnings: [`discovery source "${sourceKind}" timed out after ${this.sourceTimeoutMs}ms`],
      };
    }

    const warnings = [...collected.warnings];
    this.persistToCache(plan, collected.candidates, warnings);
    return { sourceKind, candidates: [...collected.candidates], servedFromCache: false, warnings };
  }

  private serveFromCache(plan: DiscoverySourcePlan): PlanRunResult | null {
    if (!this.cacheStore || !plan.probeTarget) {
      return null;
    }
    try {
      const lookup = this.cacheStore.lookup(plan.probeTarget.path, plan.probeTarget.mtimeMs);
      if (!lookup || lookup.stale) {
        return null;
      }
      const candidate = parseDiscoveredAgentCandidate({
        fingerprint: lookup.entry.fingerprint,
        sourceKind: lookup.entry.sourceKind,
        evidence: lookup.entry.evidence,
        rawManifest: lookup.entry.rawManifest,
        declaredCapabilities: lookup.entry.declaredCapabilities,
      });
      if (!candidate) {
        return null;
      }
      return {
        sourceKind: plan.source.sourceKind,
        candidates: [candidate],
        servedFromCache: true,
        warnings: [`served from discovery cache: ${plan.source.sourceKind} probe target ${plan.probeTarget.path} unchanged (path+mtime)`],
      };
    } catch {
      // Cache-side failures must never suppress the live probe; the mirrored
      // failure surfaces as a warning from persistToCache instead.
      return null;
    }
  }

  private persistToCache(
    plan: DiscoverySourcePlan,
    candidates: readonly DiscoveredAgentCandidate[],
    warnings: string[],
  ): void {
    if (!this.cacheStore || !plan.probeTarget || candidates.length === 0) {
      return;
    }
    const representative = candidates[0];
    if (!representative) {
      return;
    }
    try {
      this.cacheStore.save({
        fingerprint: representative.fingerprint,
        sourceKind: representative.sourceKind,
        evidence: representative.evidence,
        rawManifest: representative.rawManifest,
        declaredCapabilities: representative.declaredCapabilities,
        path: plan.probeTarget.path,
        mtimeMs: plan.probeTarget.mtimeMs,
      });
      if (candidates.length > 1) {
        warnings.push(
          `discovery source "${plan.source.sourceKind}" produced ${candidates.length} candidates from one probe target; caching the first as representative`,
        );
      }
    } catch (error: unknown) {
      warnings.push(
        `discovery cache write failed for "${plan.source.sourceKind}": ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Races the (already fail-soft) collect against the per-source timeout.
   * A losing collect keeps running detached; its eventual result is
   * ignored and its eventual rejection is swallowed so it can never
   * surface as an unhandled rejection after the race settled.
   */
  private async collectWithTimeout(source: DiscoverySource): Promise<DiscoveryCollectionResult | null> {
    const collectPromise = collectFromDiscoverySource(source);
    void collectPromise.catch(() => {});
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        collectPromise,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), this.sourceTimeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
