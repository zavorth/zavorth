/**
 * Explicit Memory Dreaming phases (light / deep / REM).
 * light = prune/merge/refresh dream cycle (backtest, dialectic debate and economy
 * governance disabled); deep = full dream cycle (backtest + dialectic + economy
 * enabled); rem = counterfactual REM replay against the trust ledger.
 * Scheduler decisions are metadata only and every run writes a preview receipt —
 * this service never performs a durable promote.
 */

import path from 'node:path';
import type {
  MnemosDreamCycleInput,
  MnemosDreamCycleScheduleDecision,
  MnemosDreamCycleSnapshot,
} from '../../../../contracts/memory/MnemosDreamCycleContract.js';
import type {
  IMnemosRemReplayService,
  RemReplayCurrentFact,
  RemReplayEpisode,
  RemReplayResult,
} from '../../../../contracts/memory/MnemosRemReplayContract.js';
import type {
  MemoryDreamingPhaseYaml,
  MemoryDreamingYamlConfig,
} from '../../../../shared/config/zavorthYaml.js';
import { createDefaultDreamCycleRunner, defaultDreamingPhaseReceiptWriter } from '../../infrastructure/adapters/MnemosDreamingLegacyAdapters.js';
import { MnemosRemReplayService } from './MnemosRemReplayService.js';
import {
  DREAMING_PHASE_NAMES,
  type DreamingPhaseName,
  type DreamingPhaseReceiptWriter,
  type IMnemosDreamCycleRunner,
} from '../../domain/ports/MnemosDreamingPorts.js';

export type { DreamingPhaseName };

const DEFAULT_MINIMUM_SESSIONS = 5;
const DEFAULT_MINIMUM_IDLE_MINUTES = 30;

const DEFAULT_MINIMUM_INTERVAL_HOURS: Record<DreamingPhaseName, number> = {
  light: 8,
  deep: 24,
  rem: 48,
};

export type ResolvedDreamingPhase = {
  phase: DreamingPhaseName;
  enabled: boolean;
  cron: string | null;
  minimumIntervalHours: number;
  minimumSessions: number;
  approval: 'preview' | 'review';
  model: string | null;
};

export type ResolvedDreamingPhases = Record<DreamingPhaseName, ResolvedDreamingPhase>;

/**
 * Merges `memory.dreaming` yaml (partial, optional) with per-phase defaults.
 * Old configs without `dreaming` resolve to fully enabled defaults.
 */
export function resolveDreamingPhases(
  dreaming: MemoryDreamingYamlConfig | null | undefined,
): ResolvedDreamingPhases {
  const source: Partial<Record<DreamingPhaseName, Partial<MemoryDreamingPhaseYaml>>> =
    dreaming && typeof dreaming === 'object' ? dreaming : {};

  const resolveOne = (phase: DreamingPhaseName): ResolvedDreamingPhase => {
    const configured = source[phase] || {};
    const minimumIntervalHours = typeof configured.minimumIntervalHours === 'number'
      && configured.minimumIntervalHours > 0
      ? configured.minimumIntervalHours
      : DEFAULT_MINIMUM_INTERVAL_HOURS[phase];
    const minimumSessions = typeof configured.minimumSessions === 'number'
      && configured.minimumSessions >= 0
      ? Math.floor(configured.minimumSessions)
      : DEFAULT_MINIMUM_SESSIONS;
    return {
      phase,
      enabled: configured.enabled ?? true,
      cron: typeof configured.cron === 'string' && configured.cron.trim()
        ? configured.cron.slice(0, 120)
        : null,
      minimumIntervalHours,
      minimumSessions,
      approval: configured.approval === 'review' ? 'review' : 'preview',
      model: typeof configured.model === 'string' && configured.model.trim()
        ? configured.model.slice(0, 120)
        : null,
    };
  };

  return {
    light: resolveOne('light'),
    deep: resolveOne('deep'),
    rem: resolveOne('rem'),
  };
}

export type MemoryDreamingPhaseScheduleInput = {
  lastRunAt?: string | null;
  sessionsSince: number;
  idleMinutes: number;
};

export type MemoryDreamingPhaseScheduleDecision = {
  phase: DreamingPhaseName;
  enabled: boolean;
  shouldRun: boolean;
  reasons: string[];
  nextEligibleAt: string | null;
  minimumIntervalHours: number;
  safety: {
    schedulerDecisionOnly: true;
    sourceStoreImmutable: true;
  };
};

export type DreamingPhaseRunOptions = {
  /** Dream cycle input overrides for the light/deep phases (phase flags stay fixed). */
  dream?: Partial<MnemosDreamCycleInput>;
  /** REM replay inputs; omitted means replay defaults (no episodes, no facts). */
  rem?: {
    episodes?: readonly RemReplayEpisode[];
    currentFacts?: readonly RemReplayCurrentFact[];
  };
};

export type MemoryDreamingPhaseRunResult = {
  phase: DreamingPhaseName;
  generatedAt: string;
  status: string;
  candidateCount: number;
  quarantineCount: number;
  actionCount: number;
  snapshot: MnemosDreamCycleSnapshot | null;
  remReplay: RemReplayResult | null;
};

export type MemoryDreamingPhasesServiceDeps = {
  projectRoot?: string | null;
  dreaming?: MemoryDreamingYamlConfig | null;
  now?: () => Date;
  dreamCycle?: IMnemosDreamCycleRunner;
  receiptWriter?: DreamingPhaseReceiptWriter;
  remReplay?: Pick<IMnemosRemReplayService, 'runRemReplay'>;
};

export class MemoryDreamingPhasesService {
  private readonly projectRoot: string | null;
  private readonly dreaming: MemoryDreamingYamlConfig | null | undefined;
  private readonly dreamCycle: IMnemosDreamCycleRunner;
  private readonly receiptWriter: DreamingPhaseReceiptWriter;
  private readonly remReplay: Pick<IMnemosRemReplayService, 'runRemReplay'>;

  public constructor(deps: MemoryDreamingPhasesServiceDeps = {}) {
    this.projectRoot = deps.projectRoot ? path.resolve(deps.projectRoot) : null;
    this.dreaming = deps.dreaming;
    this.dreamCycle = deps.dreamCycle || createDefaultDreamCycleRunner(deps.now);
    this.receiptWriter = deps.receiptWriter ?? defaultDreamingPhaseReceiptWriter;
    this.remReplay = deps.remReplay || new MnemosRemReplayService({ clock: deps.now });
  }

  public resolvePhases(): ResolvedDreamingPhases {
    return resolveDreamingPhases(this.dreaming);
  }

  /**
   * shouldRun-style threshold decision for one phase: minimum interval elapsed,
   * session threshold reached and idle window available. Disabled phases never
   * qualify and are answered without consulting the engine.
   */
  public decidePhase(
    phase: DreamingPhaseName,
    schedule: MemoryDreamingPhaseScheduleInput,
  ): MemoryDreamingPhaseScheduleDecision {
    const resolved = this.resolvePhases()[phase];
    if (!resolved.enabled) {
      return {
        phase,
        enabled: false,
        shouldRun: false,
        reasons: ['phase disabled in zavorth.yml (memory.dreaming)'],
        nextEligibleAt: null,
        minimumIntervalHours: resolved.minimumIntervalHours,
        safety: {
          schedulerDecisionOnly: true,
          sourceStoreImmutable: true,
        },
      };
    }
    const decision: MnemosDreamCycleScheduleDecision = this.dreamCycle.shouldRun({
      lastDreamAt: schedule.lastRunAt ?? null,
      sessionsSinceLastDream: schedule.sessionsSince,
      idleMinutes: schedule.idleMinutes,
      minimumIntervalHours: resolved.minimumIntervalHours,
      minimumSessions: resolved.minimumSessions,
      minimumIdleMinutes: DEFAULT_MINIMUM_IDLE_MINUTES,
    });
    return {
      phase,
      enabled: true,
      shouldRun: decision.shouldRun,
      reasons: decision.reasons,
      nextEligibleAt: decision.nextEligibleAt,
      minimumIntervalHours: resolved.minimumIntervalHours,
      safety: decision.safety,
    };
  }

  /**
   * Routes one explicit dreaming phase to its engine:
   * light  → dream cycle with backtest / dialectic debate / economy governance DISABLED,
   * deep   → dream cycle with backtest + dialectic debate + economy governance ENABLED,
   * rem    → counterfactual REM replay (service defaults).
   * Every run records a preview receipt when a project root is configured.
   */
  public async runPhase(
    phase: DreamingPhaseName,
    options: DreamingPhaseRunOptions = {},
  ): Promise<MemoryDreamingPhaseRunResult> {
    if (!DREAMING_PHASE_NAMES.includes(phase)) {
      throw new Error(`Unknown dreaming phase: ${String(phase)}`);
    }
    if (phase === 'rem') {
      return this.runRemPhase(options);
    }
    return this.runDreamPhase(phase, options);
  }

  private async runDreamPhase(
    phase: 'light' | 'deep',
    options: DreamingPhaseRunOptions,
  ): Promise<MemoryDreamingPhaseRunResult> {
    const deep = phase === 'deep';
    const input: MnemosDreamCycleInput = {
      storeId: `memory-dreaming:${phase}`,
      sessions: [],
      ...(options.dream || {}),
      // Phase semantics are fixed and always win over caller overrides.
      requireBacktestLift: deep,
      enableDialecticDebate: deep,
      enableEconomyGovernance: deep,
    };
    const snapshot = await this.dreamCycle.buildCycleWithDebate(input);
    const result: MemoryDreamingPhaseRunResult = {
      phase,
      generatedAt: snapshot.generatedAt,
      status: snapshot.status,
      candidateCount: snapshot.candidateStore.memories.length,
      quarantineCount: snapshot.quarantine.length,
      actionCount: snapshot.actions.length,
      snapshot,
      remReplay: null,
    };
    this.writeReceipt(result);
    return result;
  }

  private async runRemPhase(options: DreamingPhaseRunOptions): Promise<MemoryDreamingPhaseRunResult> {
    const remResult = await this.remReplay.runRemReplay(
      options.rem?.episodes ?? [],
      options.rem?.currentFacts ?? [],
    );
    const candidateCount = remResult.contradictions.length;
    const quarantineCount = remResult.invalidatedCount;
    const actionCount = Object.keys(remResult.receipt.trustPenaltiesApplied).length;
    const result: MemoryDreamingPhaseRunResult = {
      phase: 'rem',
      generatedAt: remResult.receipt.timestamp,
      status: candidateCount > 0 || quarantineCount > 0 ? 'needs-review' : 'ready',
      candidateCount,
      quarantineCount,
      actionCount,
      snapshot: null,
      remReplay: remResult,
    };
    this.writeReceipt(result);
    return result;
  }

  private writeReceipt(result: MemoryDreamingPhaseRunResult): void {
    if (!this.projectRoot) return;
    this.receiptWriter(this.projectRoot, {
      phase: result.phase,
      lastRunAt: result.generatedAt,
      status: result.status,
      candidateCount: result.candidateCount,
      quarantineCount: result.quarantineCount,
      actionCount: result.actionCount,
    });
  }
}
