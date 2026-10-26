import { HybridMemoryService } from '../../src/domain/memory/application/HybridMemoryService.js';
import { SqliteFtsMemoryBackend } from '../../src/domain/memory/infrastructure/persistence/SqliteFtsMemoryAdapter.js';

describe('HybridMemoryService FTS lexical recall', () => {
  it('merges FTS sources alongside ledger and vector recall', async () => {
    const fts = new SqliteFtsMemoryBackend({ dbPath: ':memory:' });
    try {
      fts.write({ text: 'Staging cluster deploy checklist with approval gates' });
      const service = new HybridMemoryService({
        now: () => new Date('2026-04-14T12:00:00.000Z'),
        layeredMemory: null,
        memoryPlane: null,
        embeddingService: null,
        vectorStore: null,
        createVectorStore: null,
        ftsMemory: fts,
      });
      const recall = await service.previewRecall({
        sessionId: 'session-fts-1',
        query: 'staging cluster deploy checklist',
        limit: 4,
      });
      expect(recall.ok).toBe(true);
      const ftsSources = recall.sources.filter((source) => source.source === 'SqliteFtsMemoryBackend');
      expect(ftsSources.length).toBeGreaterThan(0);
      expect(ftsSources[0]?.kind).toBe('memory');
      expect(recall.summary.total).toBeGreaterThanOrEqual(ftsSources.length);
    } finally {
      fts.close();
    }
  });

  it('recalls without FTS exactly as before', async () => {
    const service = new HybridMemoryService({
      now: () => new Date('2026-04-14T12:00:00.000Z'),
      layeredMemory: null,
      memoryPlane: null,
      embeddingService: null,
      vectorStore: null,
      createVectorStore: null,
    });
    const recall = await service.previewRecall({ sessionId: 's', query: 'anything here' });
    expect(recall.ok).toBe(true);
    expect(recall.sources).toEqual([]);
  });

  it('warns instead of failing when FTS throws', async () => {
    const service = new HybridMemoryService({
      layeredMemory: null,
      memoryPlane: null,
      embeddingService: null,
      vectorStore: null,
      createVectorStore: null,
      ftsMemory: {
        query: () => {
          throw new Error('fts down');
        },
      },
    });
    const recall = await service.previewRecall({ sessionId: 's', query: 'anything here' });
    expect(recall.ok).toBe(true);
    expect(recall.warnings.some((warning) => warning.includes('FTS'))).toBe(true);
  });
});
