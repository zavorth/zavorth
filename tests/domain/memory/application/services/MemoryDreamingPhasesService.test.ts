import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MemoryDreamingPhasesService,
} from '../../../../../src/domain/memory/application/services/MemoryDreamingPhasesService.js';
import {
  dreamingPhaseReceiptsPath,
  readDreamingPhaseReceipts,
  type DreamingPhaseName,
} from '../../../../../src/domain/memory/infrastructure/dreaming/DreamingPhaseReceipts.js';
import type {
  MnemosDreamCycleInput,
  MnemosDreamCycleScheduleDecision,
  MnemosDreamCycleSnapshot,
} from '../../../../../src/contracts/memory/MnemosDreamCycleContract.js';
import type {
  RemReplayCurrentFact,
  RemReplayEpisode,
  RemReplayResult,
} from '../../../../../src/contracts/memory/MnemosRemReplayContract.js';

function dreamSnapshotFixture(): MnemosDreamCycleSnapshot {
  return {
    version: 'mnemos-dream-cycle/v1',
    generatedAt: '2026-10-02T11:00:00.000Z',
    status: 'needs-review',
    sourceStore: { storeId: 'src', immutable: true, sessionsRead: 0, memoriesRead: 0 },
    candidateStore: {
      storeId: 'cand',
      status: 'candidate',
      memories: [
        {
          id: 'm1',
          kind: 'project-fact',
          text: 'Prefers concise answers',
          evidenceRefs: ['e1'],
          confidence: 0.9,
          updatedAt: '2026-10-01T00:00:00.000Z',
          expiry: null,
        },
      ],
    },
    actions: [
      { actionId: 'a1', kind: 'merge-duplicate', evidenceRefs: ['e1'], summary: 'Merged duplicate memory observations.' },
      { actionId: 'a2', kind: 'prune-stale', evidenceRefs: ['e2'], summary: 'Pruned stale low-confidence observation.' },
    ],
    quarantine: [
      { id: 'q1', kind: 'secret', evidenceRefs: ['e3'], approvalRequired: true, summary: 'Secret-bearing observation was quarantined.' },
    ],
    review: {
      applyCommand: 'mnemos dream apply cand',
      rejectCommand: 'mnemos dream reject cand',
      rollbackAvailable: true,
      receiptId: 'rec-1',
    },
    safety: {
      sourceStoreImmutable: true,
      separateCandidateStore: true,
      rawSecretsSerialized: false,
      sensitivePsychologyQuarantined: true,
      policyChangesQuarantined: true,
      redactionBeforeWrite: true,
    },
  };
}

function fakeDreamCycle() {
  const cycleInputs: MnemosDreamCycleInput[] = [];
  const scheduleInputs: Array<Record<string, unknown>> = [];
  const scheduleDecision = (): MnemosDreamCycleScheduleDecision => ({
    shouldRun: true,
    reasons: ['minimum interval elapsed', 'session threshold reached', 'idle window available'],
    nextEligibleAt: '2026-10-02T20:00:00.000Z',
    safety: { schedulerDecisionOnly: true, sourceStoreImmutable: true },
  });
  const service = {
    shouldRun: (input: Record<string, unknown>) => {
      scheduleInputs.push(input);
      return scheduleDecision();
    },
    buildCycleWithDebate: async (input: MnemosDreamCycleInput) => {
      cycleInputs.push(input);
      return dreamSnapshotFixture();
    },
  };
  return { cycleInputs, scheduleInputs, service };
}

function remResultFixture(): RemReplayResult {
  return {
    episodesReplayed: 2,
    contradictions: [
      {
        factKey: 'db',
        originalFact: 'sqlite',
        contradictingEvidence: 'migrated to postgres',
        detectedInEpisodeId: 'ep-1',
        suggestedAction: 'decay-trust',
        appliedPenalty: 0.25,
      },
      {
        factKey: 'feature-flag',
        originalFact: 'enabled',
        contradictingEvidence: 'flag disabled',
        detectedInEpisodeId: 'ep-2',
        suggestedAction: 'invalidate',
        appliedPenalty: 0.25,
      },
    ],
    invalidatedCount: 1,
    receipt: {
      receiptId: 'receipt_rem_replay_test',
      operation: 'memory.replay.rem.receipt',
      replayedEpisodesCount: 2,
      contradictionsFound: 2,
      invalidatedFactKeys: ['feature-flag'],
      trustPenaltiesApplied: { db: 0.25, 'feature-flag': 0.25 },
      timestamp: '2026-10-02T10:30:00.000Z',
      signature: 'test-signature',
    },
  };
}

function fakeRemReplay() {
  const calls: Array<{ episodes: readonly RemReplayEpisode[]; currentFacts: readonly RemReplayCurrentFact[] }> = [];
  const service = {
    runRemReplay: async (
      episodes: readonly RemReplayEpisode[],
      currentFacts: readonly RemReplayCurrentFact[],
    ) => {
      calls.push({ episodes, currentFacts });
      return remResultFixture();
    },
  };
  return { calls, service };
}

const NOW = new Date('2026-10-02T12:00:00.000Z');
const NINE_HOURS_AGO = '2026-10-02T03:00:00.000Z';
const FOUR_HOURS_AGO = '2026-10-02T08:00:00.000Z';
const TWENTY_FIVE_HOURS_AGO = '2026-10-01T11:00:00.000Z';
const FORTY_NINE_HOURS_AGO = '2026-09-30T11:00:00.000Z';

describe('MemoryDreamingPhasesService', () => {
  describe('resolvePhases', () => {
    it('defaults every phase when no dreaming config exists', () => {
      const phases = new MemoryDreamingPhasesService().resolvePhases();
      expect(phases.light).toMatchObject({
        phase: 'light',
        enabled: true,
        cron: null,
        minimumIntervalHours: 8,
        minimumSessions: 5,
        approval: 'preview',
        model: null,
      });
      expect(phases.deep).toMatchObject({ phase: 'deep', enabled: true, minimumIntervalHours: 24 });
      expect(phases.rem).toMatchObject({ phase: 'rem', enabled: true, minimumIntervalHours: 48 });
    });

    it('merges partial yaml overrides on top of the defaults', () => {
      const service = new MemoryDreamingPhasesService({
        dreaming: {
          light: { minimumIntervalHours: 4, approval: 'review', model: 'test-model', cron: '0 */4 * * *' },
          rem: { enabled: false },
        },
      });
      const phases = service.resolvePhases();
      expect(phases.light.minimumIntervalHours).toBe(4);
      expect(phases.light.approval).toBe('review');
      expect(phases.light.model).toBe('test-model');
      expect(phases.light.cron).toBe('0 */4 * * *');
      expect(phases.light.enabled).toBe(true);
      expect(phases.deep.minimumIntervalHours).toBe(24);
      expect(phases.rem.enabled).toBe(false);
      expect(phases.rem.minimumIntervalHours).toBe(48);
    });
  });

  describe('decidePhase', () => {
    function scheduler() {
      return new MemoryDreamingPhasesService({ now: () => NOW });
    }

    it('runs a phase once interval, sessions and idle thresholds are met', () => {
      const decision = scheduler().decidePhase('light', {
        lastRunAt: NINE_HOURS_AGO,
        sessionsSince: 5,
        idleMinutes: 30,
      });
      expect(decision.enabled).toBe(true);
      expect(decision.shouldRun).toBe(true);
      expect(decision.minimumIntervalHours).toBe(8);
      expect(decision.nextEligibleAt).toBe('2026-10-02T11:00:00.000Z');
      expect(decision.safety).toEqual({
        schedulerDecisionOnly: true,
        sourceStoreImmutable: true,
      });
    });

    it('blocks a phase while the minimum interval has not elapsed', () => {
      const decision = scheduler().decidePhase('light', {
        lastRunAt: FOUR_HOURS_AGO,
        sessionsSince: 5,
        idleMinutes: 30,
      });
      expect(decision.shouldRun).toBe(false);
      expect(decision.reasons).toContain('minimum interval not elapsed');
    });

    it('blocks a phase below the session threshold or outside the idle window', () => {
      const sessions = scheduler().decidePhase('light', {
        lastRunAt: NINE_HOURS_AGO,
        sessionsSince: 2,
        idleMinutes: 30,
      });
      expect(sessions.shouldRun).toBe(false);
      expect(sessions.reasons).toContain('session threshold not reached');

      const idle = scheduler().decidePhase('light', {
        lastRunAt: NINE_HOURS_AGO,
        sessionsSince: 5,
        idleMinutes: 5,
      });
      expect(idle.shouldRun).toBe(false);
      expect(idle.reasons).toContain('idle window not available');
    });

    it('honors the per-phase intervals for deep (24h) and rem (48h)', () => {
      const deep = scheduler().decidePhase('deep', {
        lastRunAt: NINE_HOURS_AGO,
        sessionsSince: 5,
        idleMinutes: 30,
      });
      expect(deep.shouldRun).toBe(false);
      const deepReady = scheduler().decidePhase('deep', {
        lastRunAt: TWENTY_FIVE_HOURS_AGO,
        sessionsSince: 5,
        idleMinutes: 30,
      });
      expect(deepReady.shouldRun).toBe(true);

      const rem = scheduler().decidePhase('rem', {
        lastRunAt: TWENTY_FIVE_HOURS_AGO,
        sessionsSince: 5,
        idleMinutes: 30,
      });
      expect(rem.shouldRun).toBe(false);
      const remReady = scheduler().decidePhase('rem', {
        lastRunAt: FORTY_NINE_HOURS_AGO,
        sessionsSince: 5,
        idleMinutes: 30,
      });
      expect(remReady.shouldRun).toBe(true);
    });

    it('treats a never-run phase as immediately eligible', () => {
      const decision = scheduler().decidePhase('light', {
        lastRunAt: null,
        sessionsSince: 5,
        idleMinutes: 30,
      });
      expect(decision.shouldRun).toBe(true);
      expect(decision.nextEligibleAt).toBeNull();
    });

    it('never schedules a disabled phase', () => {
      const service = new MemoryDreamingPhasesService({
        now: () => NOW,
        dreaming: { rem: { enabled: false } },
      });
      const decision = service.decidePhase('rem', {
        lastRunAt: FORTY_NINE_HOURS_AGO,
        sessionsSince: 50,
        idleMinutes: 120,
      });
      expect(decision.enabled).toBe(false);
      expect(decision.shouldRun).toBe(false);
      expect(decision.nextEligibleAt).toBeNull();
      expect(decision.reasons.join(' ')).toMatch(/disabled/i);
    });
  });

  describe('runPhase routing', () => {
    let tmp: string;

    beforeEach(() => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dreaming-'));
    });

    afterEach(() => {
      try {
        fs.rmSync(tmp, { recursive: true, force: true });
      } catch {
        // ignore
      }
    });

    it('routes light to the dream cycle with backtest, debate and economy disabled', async () => {
      const { cycleInputs, service: dreamCycle } = fakeDreamCycle();
      const service = new MemoryDreamingPhasesService({ projectRoot: tmp, dreamCycle });
      const result = await service.runPhase('light');

      expect(cycleInputs).toHaveLength(1);
      expect(cycleInputs[0]).toMatchObject({
        storeId: 'memory-dreaming:light',
        requireBacktestLift: false,
        enableDialecticDebate: false,
        enableEconomyGovernance: false,
      });
      expect(result.phase).toBe('light');
      expect(result.status).toBe('needs-review');
      expect(result.candidateCount).toBe(1);
      expect(result.quarantineCount).toBe(1);
      expect(result.actionCount).toBe(2);
      expect(result.snapshot?.candidateStore.storeId).toBe('cand');
      expect(result.remReplay).toBeNull();
    });

    it('routes deep to the dream cycle with backtest, debate and economy enabled', async () => {
      const { cycleInputs, service: dreamCycle } = fakeDreamCycle();
      const service = new MemoryDreamingPhasesService({ projectRoot: tmp, dreamCycle });
      await service.runPhase('deep');

      expect(cycleInputs[0]).toMatchObject({
        storeId: 'memory-dreaming:deep',
        requireBacktestLift: true,
        enableDialecticDebate: true,
        enableEconomyGovernance: true,
      });
    });

    it('keeps phase flags fixed even when the caller overrides other dream inputs', async () => {
      const { cycleInputs, service: dreamCycle } = fakeDreamCycle();
      const service = new MemoryDreamingPhasesService({ projectRoot: tmp, dreamCycle });
      await service.runPhase('light', {
        dream: { storeId: 'custom-store', requireBacktestLift: true, promotionThresholds: { minSignals: 1 } },
      });
      expect(cycleInputs[0]).toMatchObject({
        storeId: 'custom-store',
        promotionThresholds: { minSignals: 1 },
        requireBacktestLift: false,
        enableDialecticDebate: false,
        enableEconomyGovernance: false,
      });
    });

    it('routes rem to the REM replay service with replay defaults', async () => {
      const { calls, service: remReplay } = fakeRemReplay();
      const service = new MemoryDreamingPhasesService({ projectRoot: tmp, remReplay });
      const result = await service.runPhase('rem');

      expect(calls).toHaveLength(1);
      expect(calls[0]?.episodes).toEqual([]);
      expect(calls[0]?.currentFacts).toEqual([]);
      expect(result.phase).toBe('rem');
      expect(result.generatedAt).toBe('2026-10-02T10:30:00.000Z');
      expect(result.status).toBe('needs-review');
      expect(result.candidateCount).toBe(2);
      expect(result.quarantineCount).toBe(1);
      expect(result.actionCount).toBe(2);
      expect(result.snapshot).toBeNull();
      expect(result.remReplay?.receipt.receiptId).toBe('receipt_rem_replay_test');
    });

    it('forwards explicit REM episodes and current facts to the replay service', async () => {
      const { calls, service: remReplay } = fakeRemReplay();
      const service = new MemoryDreamingPhasesService({ projectRoot: tmp, remReplay });
      const episode: RemReplayEpisode = {
        episodeId: 'ep-9',
        actionSummary: 'Shipped the migration',
        assumedFacts: ['database is sqlite'],
        observedOutcome: 'migrated to postgres',
        timestamp: '2026-10-02T09:00:00.000Z',
      };
      const fact: RemReplayCurrentFact = { key: 'database', value: 'postgres' };
      await service.runPhase('rem', { rem: { episodes: [episode], currentFacts: [fact] } });

      expect(calls[0]?.episodes).toEqual([episode]);
      expect(calls[0]?.currentFacts).toEqual([fact]);
    });

    it('rejects unknown phase names at the boundary', async () => {
      const service = new MemoryDreamingPhasesService();
      await expect(
        service.runPhase('nap' as DreamingPhaseName),
      ).rejects.toThrow(/Unknown dreaming phase/);
    });
  });

  describe('scheduler receipts', () => {
    let tmp: string;

    beforeEach(() => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dreaming-receipts-'));
    });

    afterEach(() => {
      try {
        fs.rmSync(tmp, { recursive: true, force: true });
      } catch {
        // ignore
      }
    });

    it('writes one preview receipt per run under the project root', async () => {
      const dreamCycle = fakeDreamCycle().service;
      const service = new MemoryDreamingPhasesService({ projectRoot: tmp, dreamCycle });
      await service.runPhase('light');

      const file = dreamingPhaseReceiptsPath(tmp);
      expect(file).toBe(path.join(tmp, 'data', 'runtime', 'learned-knowledge', 'dream-phases-last.json'));
      expect(fs.existsSync(file)).toBe(true);

      const receipts = readDreamingPhaseReceipts(tmp);
      expect(receipts.version).toBe('dream-phases-last/1');
      expect(receipts.mode).toBe('preview');
      expect(receipts.durableMutation).toBe(false);
      expect(receipts.phases.light).toEqual({
        phase: 'light',
        lastRunAt: '2026-10-02T11:00:00.000Z',
        status: 'needs-review',
        candidateCount: 1,
        quarantineCount: 1,
        actionCount: 2,
        mode: 'preview',
      });
      expect(receipts.phases.deep).toBeNull();
      expect(receipts.phases.rem).toBeNull();
    });

    it('merges receipts per phase without dropping previous entries', async () => {
      const dreamCycle = fakeDreamCycle().service;
      const remReplay = fakeRemReplay().service;
      const service = new MemoryDreamingPhasesService({ projectRoot: tmp, dreamCycle, remReplay });
      await service.runPhase('light');
      await service.runPhase('deep');
      await service.runPhase('rem');

      const receipts = readDreamingPhaseReceipts(tmp);
      expect(receipts.phases.light?.candidateCount).toBe(1);
      expect(receipts.phases.deep?.status).toBe('needs-review');
      expect(receipts.phases.rem?.candidateCount).toBe(2);
      expect(receipts.phases.rem?.quarantineCount).toBe(1);
      expect(receipts.phases.rem?.lastRunAt).toBe('2026-10-02T10:30:00.000Z');
    });

    it('returns results without receipt persistence when no project root is configured', async () => {
      const dreamCycle = fakeDreamCycle().service;
      const service = new MemoryDreamingPhasesService({ dreamCycle });
      const result = await service.runPhase('light');
      expect(result.phase).toBe('light');
      expect(result.candidateCount).toBe(1);
      expect(result.status).toBe('needs-review');
    });

    it('fails safe to empty receipts on a corrupted store', () => {
      const file = dreamingPhaseReceiptsPath(tmp);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, '{not-json', 'utf8');
      const receipts = readDreamingPhaseReceipts(tmp);
      expect(receipts.phases).toEqual({ light: null, deep: null, rem: null });
      expect(receipts.version).toBe('dream-phases-last/1');
    });
  });
});
