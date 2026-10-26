import { formatMemoryPlaneSnapshot } from '../../src/presentation/cli/ZavorthCliSurfaceHelpers.js';
import type { ZavorthMemoryPlaneSnapshot } from '../../src/domain/memory/application/ZavorthMemoryPlaneService.js';

describe('ZavorthCliMemorySurface', () => {
  const createBaseSnapshot = (overrides?: Partial<ZavorthMemoryPlaneSnapshot>): ZavorthMemoryPlaneSnapshot => ({
    generatedAt: '2026-09-18T05:00:00.000Z',
    summary: {
      persistedMemories: 10,
      relevantMemories: 4,
      memoriesUsed: 4,
      replayTasks: 2,
      workflowRuns: 1,
      artifacts: 3,
      workspaceSignals: 2,
      timelineEvents: 5,
      historicalEvents: 1,
      changedFacts: 0,
      graphEntities: 3,
      graphRelations: 2,
    },
    memory: {
      recent: [],
      relevant: [],
      categories: ['general'],
      vectorRecall: true,
    },
    timeline: {
      recent: [],
      conflicts: [],
      latestHistoricalAt: null,
    },
    replay: null,
    artifacts: {
      recent: [{
        taskId: 'task-1',
        name: 'test-artifact',
        label: 'test-artifact',
        path: '/path/to/artifact',
        kind: 'doc',
        summary: 'test summary',
        createdAt: '2026-09-18T05:00:00.000Z',
      }],
      kinds: ['doc'],
      latestLabel: 'test-artifact',
      reusableCount: 1,
    },
    workspace: null,
    suggestedActions: [
      { id: 'act-1', label: 'Review context', command: 'zavorth memory review', reason: 'Recent memory changes', kind: 'memory' },
    ],
    narrative: {
      headline: 'Memory Plane Ready',
      operatorSummary: 'Active memories and continuity synchronized.',
    },
    lastRecallReceipt: {
      receiptId: 'receipt-mnemos-live-99',
      query: 'deploy backend services',
      skippedTrivial: false,
      totalCandidates: 8,
      selectedCount: 4,
      timestamp: '2026-09-18T05:00:00.000Z',
      signature: 'sig-test-99',
    },
    ...overrides,
  });

  it('renders memories used and recall receipt ID when available', () => {
    const snapshot = createBaseSnapshot();
    const formatted = formatMemoryPlaneSnapshot(snapshot);

    expect(formatted).toContain('- memories used: 4');
    expect(formatted).toContain('- recall receipt: receipt-mnemos-live-99');
    expect(formatted).toContain('- persisted memories: 10');
    expect(formatted).toContain('- relevant memories: 4');
  });

  it('falls back gracefully when memoriesUsed is undefined and receipt is null', () => {
    const snapshot = createBaseSnapshot({
      summary: {
        persistedMemories: 5,
        relevantMemories: 2,
        replayTasks: 0,
        workflowRuns: 0,
        artifacts: 0,
        workspaceSignals: 0,
        timelineEvents: 0,
        historicalEvents: 0,
        changedFacts: 0,
      },
      lastRecallReceipt: null,
    });

    const formatted = formatMemoryPlaneSnapshot(snapshot);

    expect(formatted).toContain('- memories used: 2');
    expect(formatted).toContain('- recall receipt: none');
  });
});
