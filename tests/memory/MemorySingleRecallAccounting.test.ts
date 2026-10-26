import { ZavorthMemoryPlaneService } from '../../src/domain/memory/application/ZavorthMemoryPlaneService.js';
import { MemoryRecallScorer } from '../../src/domain/memory/application/scoring/MemoryRecallScorer.js';
import { MemoryTrustLedger } from '../../src/domain/memory/infrastructure/persistence/MemoryTrustLedger.js';
import type { MemoryCandidate } from '../../src/contracts/memory/MemoryRecallScorerContract.js';

describe('Memory Single Recall Accounting (Anti-Double-Count)', () => {
  it('ensures MemoryRecallScorer is a pure scorer that does not mutate trust ledger recall count', async () => {
    const ledger = new MemoryTrustLedger();
    const scorer = new MemoryRecallScorer({ trustLedger: ledger });

    const candidates: MemoryCandidate[] = [
      {
        id: 101,
        key: 'pref:theme',
        value: 'dark mode',
        source: 'vector',
        relevanceScore: 0.9,
      },
    ];

    const results = await scorer.scoreCandidatesAsync(candidates, 'what theme do I use?');
    expect(results).toHaveLength(1);

    // Scorer must NOT record recall — recallCount must stay 0
    const trust = await ledger.getTrust('pref:theme');
    expect(trust.recallCount).toBe(0);
    expect(trust.queryHashes).toHaveLength(0);
  });

  it('ensures ZavorthMemoryPlaneService records recall exactly once per candidate using candidate.key', async () => {
    const ledger = new MemoryTrustLedger();

    const mockMemoryService = {
      listAll: jest.fn().mockReturnValue([]),
      listRelevant: jest.fn().mockResolvedValue([
        {
          id: 42,
          user_id: 'u1',
          key: 'config:editor',
          value: 'VS Code with Vim bindings',
          category: 'editor',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          distance: 0.2, // high relevance
        },
      ]),
    };

    const plane = new ZavorthMemoryPlaneService({
      memoryService: mockMemoryService as any,
      memoryTrustLedger: ledger,
    });

    const snapshot = await plane.buildSnapshot({ userId: 'u1', query: 'what editor do I use?' });
    expect(snapshot.memory.relevant).toHaveLength(1);
    expect(snapshot.memory.relevant[0].key).toBe('config:editor');

    // Trust ledger should have recorded recall on candidate.key EXACTLY once
    const trust = await ledger.getTrust('config:editor');
    expect(trust.recallCount).toBe(1);

    // Ensure it did not record under the numeric ID '42'
    const trustById = await ledger.getTrust('42');
    expect(trustById.recallCount).toBe(0);
  });
});
