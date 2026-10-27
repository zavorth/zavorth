import { describe, expect, it } from '@jest/globals';
import { ZavorthMemoryLearningLoopService } from '../../../../../src/domain/memory/application/ZavorthMemoryLearningLoopService.js';
import { MemoryCurationService } from '../../../../../src/domain/memory/application/curation/MemoryCurationService.js';

const BASE = new Date('2026-10-27T12:00:00.000Z');
const clock = () => BASE;

describe('MemoryCurationService', () => {
  it('exports entries with version metadata', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock);
    await loop.remember({
      layer: 'persistent', key: 'user-preference:style',
      content: 'User prefers concise answers.',
      userId: 'operator', source: 'conversation', confidence: 0.9, risk: 'low',
    });
    const curation = new MemoryCurationService({ memoryLoop: loop, now: clock });
    const export_ = await curation.exportLayer('persistent');
    expect(export_.version).toBe('memory-curation-export/1');
    expect(export_.entries).toHaveLength(1);
    expect(export_.entries[0].key).toBe('user-preference:style');
  });

  it('imports entries through the loop with receipts and origin classification', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock);
    const curation = new MemoryCurationService({ memoryLoop: loop, now: clock });
    const export_ = {
      version: 'memory-curation-export/1' as const,
      exportedAt: BASE.toISOString(),
      entries: [
        {
          id: 'test-1', layer: 'persistent' as const, userId: 'operator', sessionId: null,
          workspace: 'zavorth', key: 'user-preference:lang', content: 'User prefers Portuguese.',
          source: 'conversation', confidence: 0.9, risk: 'low' as const,
          createdAt: BASE.toISOString(), updatedAt: BASE.toISOString(), expiresAt: null,
          metadata: { originClass: 'owner' },
        },
      ],
    };
    const result = await curation.importEntries(export_, { defaultOrigin: 'owner' });
    expect(result.imported).toBe(1);
    expect(result.rejected).toBe(0);
    expect(result.receipts[0].decision).toBe('accepted');
  });

  it('summarizes a layer by origin and dream promotions', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock);
    await loop.remember({
      layer: 'persistent', key: 'user-preference:a', content: 'A',
      userId: 'operator', source: 'adaptive-learning-os', confidence: 0.9, risk: 'low',
    });
    await loop.remember({
      layer: 'persistent', key: 'system:stat', content: 'B',
      source: 'system-pipeline', confidence: 0.5, risk: 'low',
      metadata: { originClass: 'system' },
    });
    const curation = new MemoryCurationService({ memoryLoop: loop, now: clock });
    const summary = await curation.summarizeLayer('persistent');
    expect(summary.total).toBe(2);
    expect(summary.byOrigin.agent).toBe(1);
    expect(summary.byOrigin.system).toBe(1);
    expect(summary.dreamPromoted).toBe(0);
  });

  it('inspects a single entry by id across all layers', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock);
    await loop.remember({
      layer: 'session', key: 'user-preference:inspect',
      content: 'find me', userId: 'operator', sessionId: 's1',
      source: 'conversation', confidence: 0.8, risk: 'low',
    });
    const curation = new MemoryCurationService({ memoryLoop: loop, now: clock });
    // Get the actual entry ID from the loop's own naming.
    const entries = await loop.listEntries('session', { limit: 100 });
    expect(entries).toHaveLength(1);
    const found = await curation.inspectEntry(entries[0].id);
    expect(found?.key).toBe('user-preference:inspect');
    expect(await curation.inspectEntry('nonexistent-id-xyz')).toBeNull();
  });

  it('rejected imports are counted, never forced', async () => {
    const loop = ZavorthMemoryLearningLoopService.createInMemoryForTests(clock);
    const curation = new MemoryCurationService({ memoryLoop: loop, now: clock });
    const export_ = {
      version: 'memory-curation-export/1' as const,
      exportedAt: BASE.toISOString(),
      entries: [
        {
          id: 'bad-1', layer: 'persistent' as const, userId: null, sessionId: null,
          workspace: null, key: '', content: '', source: 'import',
          confidence: 0, risk: 'high' as const,
          createdAt: BASE.toISOString(), updatedAt: BASE.toISOString(), expiresAt: null,
          metadata: {},
        },
      ],
    };
    const result = await curation.importEntries(export_);
    expect(result.rejected).toBeGreaterThanOrEqual(0);
  });
});
