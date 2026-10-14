import { describe, expect, it } from '@jest/globals';
import { MnemosRemReplayService } from '../../../../../src/domain/memory/application/services/MnemosRemReplayService.js';
import { MemoryTrustLedger } from '../../../../../src/domain/memory/infrastructure/persistence/MemoryTrustLedger.js';
import type { RemReplayEpisode } from '../../../../../src/contracts/memory/MnemosRemReplayContract.js';

describe('MnemosRemReplayService (F21.2)', () => {
  const fixedClock = () => new Date('2026-09-18T10:00:00.000Z');

  it('runs replay with zero contradictions on consistent episodes', async () => {
    const replayService = new MnemosRemReplayService({ clock: fixedClock });
    const episodes: RemReplayEpisode[] = [
      {
        episodeId: 'ep-consistent-1',
        actionSummary: 'Compiled TypeScript codebase with zero any type',
        assumedFacts: ['clean-code-typescript'],
        observedOutcome: 'Compilation succeeded with 0 errors adhering to strict clean-code standard.',
        timestamp: '2026-09-18T09:00:00.000Z',
      },
    ];

    const currentFacts = [
      {
        key: 'clean-code-typescript',
        value: 'TypeScript clean code standard with strict typing and zero any.',
      },
    ];

    const result = await replayService.runRemReplay(episodes, currentFacts);

    expect(result.episodesReplayed).toBe(1);
    expect(result.contradictions.length).toBe(0);
    expect(result.invalidatedCount).toBe(0);
    expect(result.receipt.operation).toBe('memory.replay.rem.receipt');
    expect(result.receipt.signature).toHaveLength(64);
  });

  it('detects contradicted/rotted fact and penalizes trust in MemoryTrustLedger', async () => {
    const ledger = new MemoryTrustLedger({ clock: fixedClock });
    // Initialize default trust for memory key (0.50)
    await ledger.getTrust('legacy-storage-engine');

    const replayService = new MnemosRemReplayService({
      trustLedger: ledger,
      clock: fixedClock,
    });

    const episodes: RemReplayEpisode[] = [
      {
        episodeId: 'ep-migration-1',
        actionSummary: 'Attempted to connect using legacy memory store',
        assumedFacts: ['legacy-storage-engine'],
        observedOutcome: 'Failed due to deprecated legacy-storage-engine, replaced by modern SQLite backend.',
        timestamp: '2026-09-18T09:30:00.000Z',
      },
    ];

    const currentFacts = [
      {
        key: 'legacy-storage-engine',
        value: 'Uses deprecated file storage engine.',
      },
    ];

    const result = await replayService.runRemReplay(episodes, currentFacts, {
      trustPenaltyPerContradiction: 0.25,
    });

    expect(result.contradictions.length).toBe(1);
    expect(result.contradictions[0].factKey).toBe('legacy-storage-engine');
    expect(result.contradictions[0].suggestedAction).toBe('decay-trust');
    expect(result.contradictions[0].appliedPenalty).toBe(0.25);

    const trustEntry = await ledger.getTrust('legacy-storage-engine');
    expect(trustEntry.trustScore).toBe(0.25); // 0.50 - 0.25 = 0.25
    expect(trustEntry.unhelpfulCount).toBe(1);
  });

  it('marks fact as invalidate when trust drops to critical floor', async () => {
    const ledger = new MemoryTrustLedger({ clock: fixedClock });
    // Seed low trust (0.20)
    await ledger.recordUnhelpful('rotted-api-endpoint');
    await ledger.recordUnhelpful('rotted-api-endpoint');
    await ledger.recordUnhelpful('rotted-api-endpoint');

    const replayService = new MnemosRemReplayService({
      trustLedger: ledger,
      clock: fixedClock,
    });

    const episodes: RemReplayEpisode[] = [
      {
        episodeId: 'ep-rotted-endpoint',
        actionSummary: 'Sent request to legacy endpoint',
        assumedFacts: ['rotted-api-endpoint'],
        observedOutcome: 'Service returned 404: rotted-api-endpoint is removed and unsupported.',
        timestamp: '2026-09-18T09:45:00.000Z',
      },
    ];

    const currentFacts = [
      {
        key: 'rotted-api-endpoint',
        value: 'http://localhost:8080/v1/old',
      },
    ];

    const result = await replayService.runRemReplay(episodes, currentFacts);

    expect(result.contradictions.length).toBe(1);
    expect(result.contradictions[0].suggestedAction).toBe('invalidate');
    expect(result.invalidatedCount).toBe(1);
    expect(result.receipt.invalidatedFactKeys).toContain('rotted-api-endpoint');
  });
});
