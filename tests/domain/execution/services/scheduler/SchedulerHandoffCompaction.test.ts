import { describe, it, expect, beforeEach } from '@jest/globals';
import { HandoffStateSynthesizerService } from '../../../../../src/domain/execution/application/services/scheduler/HandoffStateSynthesizerService.js';
import type { ContextCompactionMessage } from '../../../../../src/application/services/ContextCompactionService.js';

describe('SchedulerHandoffCompaction (HandoffStateSynthesizerService)', () => {
  let synthesizer: HandoffStateSynthesizerService;

  beforeEach(() => {
    synthesizer = new HandoffStateSynthesizerService();
  });

  it('synthesizes a compact transition summary with >= 85% token waste reduction', () => {
    // Generate a simulated history of 20 conversational watchdog turns (~2500 words / 3500 tokens)
    const historyMessages: ContextCompactionMessage[] = [];
    for (let i = 0; i < 20; i++) {
      historyMessages.push({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: `Turn ${i}: Watchdog monitored database cluster health, verified connection pool status, inspected replication lag of 12ms across replicas, checked cache hit ratio at 98.4%, and confirmed background vacuum worker completed without deadlocks. Cumulative log buffer entry #${i}.`,
      });
    }

    const result = synthesizer.synthesize({
      taskId: 'task-watchdog-db',
      command: 'zavorth db inspect-health',
      lastOutput: 'All 6 database nodes healthy. Replication lag: 12ms. Zero blocked transactions.',
      lastStatus: 'completed',
      activeMandate: 'Continuously verify DB health and failover metrics',
      modifiedPaths: ['data/runtime/db-status.json'],
      historyMessages,
    });

    expect(result.taskId).toBe('task-watchdog-db');
    expect(result.transitionSummary).toContain('[HANDOFF COMPACTION]');
    expect(result.transitionSummary).toContain('task-watchdog-db');
    expect(result.transitionSummary).toContain('Key Findings: All 6 database nodes healthy');
    expect(result.tokenMetrics.cumulativeTokensBefore).toBeGreaterThan(1000);
    expect(result.tokenMetrics.handoffTokensAfter).toBeLessThan(150);
    // Verifies the anti-token-waste target (e.g. > 85%, reaching 90%+ waste reduction)
    expect(result.tokenMetrics.wasteReductionPercent).toBeGreaterThanOrEqual(85);
  });

  it('stores and retrieves latest snapshot by taskId', () => {
    synthesizer.synthesize({
      taskId: 'task-cloud-sync',
      command: 'zavorth cloud sync',
      lastOutput: 'Sync complete. 42 files updated.',
      lastStatus: 'completed',
    });

    const snapshot = synthesizer.getLatestSnapshot('task-cloud-sync');
    expect(snapshot).not.toBeNull();
    expect(snapshot?.transitionSummary).toContain('task-cloud-sync');

    synthesizer.clearSnapshot('task-cloud-sync');
    expect(synthesizer.getLatestSnapshot('task-cloud-sync')).toBeNull();
  });
});
