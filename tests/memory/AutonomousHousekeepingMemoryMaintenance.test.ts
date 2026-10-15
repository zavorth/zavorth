import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AutonomousHousekeepingAgentService } from '../../src/domain/ops/infrastructure/AutonomousHousekeepingAgentService.js';
import { MnemosRemReplayService } from '../../src/domain/memory/application/domain/memory/application/services/MnemosRemReplayService.js';
import { ProspectiveIntentionStore } from '../../src/domain/memory/infrastructure/persistence/ProspectiveIntentionStore.js';
function silentScorecard() {
  return {
    buildSnapshot: () => ({
      summary: { posture: 'healthy' },
      gate: { status: 'pass' },
      actions: [],
      narrative: { operatorSummary: 'ok', nextAction: '' },
    }),
  };
}

const silentLogs = { rotateOversizedLogs: () => [] };
const silentArtifacts = { cleanupVisualSmokeProfiles: () => ({ deletedEntries: 0, freedBytes: 0 }) };
const pipeline = () => ({
  buildLink: () => ({ traceId: 't', runId: 'r', sessionId: null, lifecycle: [] }),
});

describe('AutonomousHousekeepingAgentService memory maintenance (F21.2/F21.3 wiring)', () => {
  const now = () => new Date('2026-06-05T12:00:00.000Z');

  it('records both memory operations as skipped-honest when no service is wired', async () => {
    const service = new AutonomousHousekeepingAgentService({
      canonicalExecutionPipeline: pipeline() as never,
      architectureScorecard: silentScorecard() as never,
      logMaintenanceService: silentLogs,
      artifactMaintenanceService: silentArtifacts,
      now,
    });
    const snapshot = await service.runCycle({ triggerMaintenance: false, prepareRefactorPreview: false });
    const rem = snapshot.operations.find((op) => op.id === 'memory-rem-replay');
    expect(rem).toBeDefined();
    expect(rem?.status).toBe('skipped');
    expect(rem?.summary).toMatch(/not wired/i);
  });

  it('marks both memory operations skipped when runMemoryMaintenance is false', async () => {
    const service = new AutonomousHousekeepingAgentService({
      canonicalExecutionPipeline: pipeline() as never,
      architectureScorecard: silentScorecard() as never,
      logMaintenanceService: silentLogs,
      artifactMaintenanceService: silentArtifacts,
      now,
    });
    const snapshot = await service.runCycle({
      triggerMaintenance: false,
      prepareRefactorPreview: false,
      runMemoryMaintenance: false,
    });
    const ids = snapshot.operations
      .filter((op) => op.id === 'memory-rem-replay' || op.id === 'prospective-intentions')
      .map((op) => `${op.id}:${op.status}`);
    expect(ids).toEqual(['memory-rem-replay:skipped', 'prospective-intentions:skipped']);
  });

  it('runs the REM replay when service and providers are wired', async () => {
    const service = new AutonomousHousekeepingAgentService({
      canonicalExecutionPipeline: pipeline() as never,
      architectureScorecard: silentScorecard() as never,
      logMaintenanceService: silentLogs,
      artifactMaintenanceService: silentArtifacts,
      remReplayService: new MnemosRemReplayService({ clock: now }),
      remReplayEpisodesProvider: () => [
        {
          episodeId: 'ep-1',
          actionSummary: 'deployed v1',
          assumedFacts: ['cache flush is enabled'],
          observedOutcome: 'cache flush is no longer supported, deploy failed',
          timestamp: '2026-06-05T10:00:00.000Z',
        },
      ],
      memoryFactsProvider: () => [
        { key: 'cache flush is enabled', value: 'cache flush flag true' },
      ],
      now,
    });
    const snapshot = await service.runCycle({ triggerMaintenance: false, prepareRefactorPreview: false });
    const rem = snapshot.operations.find((op) => op.id === 'memory-rem-replay');
    expect(rem?.status).toBe('completed');
    expect(rem?.summary).toMatch(/REM replay evaluated 1 episode/);
  });

  it('surfaces due prospective intentions from a real store', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-hk-int-'));
    const store = new ProspectiveIntentionStore(path.join(dir, 'intentions.db'), {
      clock: () => new Date('2026-06-05T00:00:00.000Z'),
    });
    await store.createIntention({
      description: 'Rotate the staging certificates',
      trigger: { type: 'time', timeThreshold: '2026-06-04T00:00:00.000Z' },
    });
    try {
      const service = new AutonomousHousekeepingAgentService({
        canonicalExecutionPipeline: pipeline() as never,
        architectureScorecard: silentScorecard() as never,
        logMaintenanceService: silentLogs,
        artifactMaintenanceService: silentArtifacts,
        intentionStore: store,
        now,
      });
      const snapshot = await service.runCycle({ triggerMaintenance: false, prepareRefactorPreview: false });
      const intentions = snapshot.operations.find((op) => op.id === 'prospective-intentions');
      expect(intentions?.status).toBe('completed');
      expect(intentions?.summary).toMatch(/1 prospective intention/);
    } finally {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
