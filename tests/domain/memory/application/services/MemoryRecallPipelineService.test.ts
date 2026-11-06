import { MemoryRecallPipelineService } from '../../../../../src/domain/memory/application/services/MemoryRecallPipelineService.js';
import { HybridMemoryService } from '../../../../../src/domain/memory/application/HybridMemoryService.js';
import {
  HYBRID_MEMORY_CONTRACT_VERSION,
  type HybridMemoryRecallResult,
  type HybridMemoryRecallSource,
} from '../../../../../src/contracts/memory/HybridMemoryContract.js';
import { type GraphNode } from '../../../../../src/domain/memory/infrastructure/graph/types.js';

const FIXED_NOW = () => new Date('2026-09-29T12:00:00.000Z');

const crossSessionSource: HybridMemoryRecallSource = {
  id: 'recall:chunk-1',
  type: 'recall',
  kind: 'vector',
  label: 'Compressed memory chunk-1',
  summary: 'Operator prefers dark mode and concise replies (recorded in a previous session).',
  source: 'MemoryVectorStore',
  score: 0.8,
  reason: 'Cross-session keyword overlap.',
  lastValidatedAt: '2026-09-01T00:00:00.000Z',
  metadata: { sessionId: 'older-session' },
};

const darkModeGraphNodes: GraphNode[] = [
  {
    id: 'node-dark-mode',
    label: 'dark mode preference',
    category: 'preference',
    description: 'The operator prefers dark mode.',
    properties: {},
    weight: 0.9,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-02T00:00:00.000Z',
  },
];

function buildHybridResult(overrides: {
  sources: HybridMemoryRecallSource[];
  warnings?: string[];
}): HybridMemoryRecallResult {
  return {
    ok: true,
    contractVersion: HYBRID_MEMORY_CONTRACT_VERSION,
    generatedAt: '2026-09-29T12:00:00.000Z',
    sessionId: 's1',
    query: 'dark mode',
    mode: 'hybrid',
    memoryMode: 'local',
    embeddingStatus: 'not_configured',
    budget: { topK: 5, contextTokenBudget: 1000, estimatedTokens: 42 },
    summary: {
      total: overrides.sources.length,
      ledger: overrides.sources.filter((source) => source.type === 'ledger').length,
      recall: overrides.sources.filter((source) => source.type === 'recall').length,
      returned: overrides.sources.length,
      ledgerAuthoritative: true,
    },
    sources: overrides.sources,
    context: 'raw hybrid context',
    warnings: overrides.warnings ?? [],
    commands: {
      preview: 'memory.recall.preview',
      sources: 'memory.sources.list',
      httpPreview: '/api/web/memory/recall',
      httpSources: '/api/web/memory/sources',
    },
  };
}

function buildHybrid(result: HybridMemoryRecallResult): HybridMemoryService {
  const hybrid = new HybridMemoryService({});
  jest.spyOn(hybrid, 'previewRecall').mockResolvedValue(result);
  return hybrid;
}

describe('MemoryRecallPipelineService', () => {
  it('joins hybrid recall with knowledge-graph traversal and returns the cross-session fixture', async () => {
    const hybrid = buildHybrid(buildHybridResult({
      sources: [crossSessionSource],
      warnings: ['Lexical FTS memory unavailable: offline.'],
    }));
    const service = new MemoryRecallPipelineService({
      now: FIXED_NOW,
      hybridMemory: hybrid,
      graphTraversal: {
        search: () => ({ nodes: darkModeGraphNodes, edges: [], depth: 1 }),
      },
    });

    const receipt = await service.recall({ query: 'dark mode', sessionId: 's1' });

    expect(receipt.ok).toBe(true);
    expect(receipt.contractVersion).toBe('memory-recall-pipeline/1');
    const ids = receipt.sources.map((source) => source.id);
    expect(ids).toContain('recall:chunk-1');
    expect(ids).toContain('graph:node-dark-mode');
    expect(receipt.context).toContain('dark mode preference');
    expect(receipt.warnings).toEqual(expect.arrayContaining(['Lexical FTS memory unavailable: offline.']));
    expect(receipt.provenance).toEqual({
      requested: false,
      written: false,
      memoryId: null,
      reason: 'not-requested',
    });
  });

  it('degrades to the hybrid-only path when the graph is unavailable', async () => {
    const hybrid = buildHybrid(buildHybridResult({
      sources: [crossSessionSource],
      warnings: ['Knowledge graph unavailable: not wired.'],
    }));
    const service = new MemoryRecallPipelineService({
      now: FIXED_NOW,
      hybridMemory: hybrid,
      graphTraversal: null,
    });

    const receipt = await service.recall({ query: 'dark mode', sessionId: 's1' });

    expect(receipt.sources.map((source) => source.id)).toEqual(['recall:chunk-1']);
    expect(receipt.warnings).toEqual(expect.arrayContaining(['Knowledge graph unavailable: not wired.']));
  });

  it('summarizes through the configured summarizer port', async () => {
    const hybrid = buildHybrid(buildHybridResult({ sources: [crossSessionSource] }));
    const summarizer = {
      summarize: jest.fn(async () => 'The operator prefers dark mode.'),
    };
    const service = new MemoryRecallPipelineService({
      now: FIXED_NOW,
      hybridMemory: hybrid,
      summarizer,
    });

    const receipt = await service.recall({ query: 'dark mode', sessionId: 's1' });

    expect(summarizer.summarize).toHaveBeenCalledWith(expect.objectContaining({ query: 'dark mode' }));
    expect(receipt.summary).toBe('The operator prefers dark mode.');
  });

  it('rejects the provenance write-back for unauthorized actors', async () => {
    const hybrid = buildHybrid(buildHybridResult({ sources: [crossSessionSource] }));
    const writeAuth = jest.fn(() => false);
    const provenanceStore = { write: jest.fn() };
    const service = new MemoryRecallPipelineService({
      now: FIXED_NOW,
      hybridMemory: hybrid,
      provenanceStore,
      writeAuth,
    });

    const receipt = await service.recall({
      query: 'dark mode',
      sessionId: 's1',
      surface: 'telegram',
      userId: 'random-user',
      persist: true,
    });

    expect(writeAuth).toHaveBeenCalled();
    expect(provenanceStore.write).not.toHaveBeenCalled();
    expect(receipt.provenance).toEqual({
      requested: true,
      written: false,
      memoryId: null,
      reason: 'learning-write-denied',
    });
  });

  it('writes a provenance-tracked memory for authorized actors', async () => {
    const hybrid = buildHybrid(buildHybridResult({ sources: [crossSessionSource] }));
    const provenanceStore = { write: jest.fn() };
    const service = new MemoryRecallPipelineService({
      now: FIXED_NOW,
      hybridMemory: hybrid,
      graphTraversal: { search: () => ({ nodes: darkModeGraphNodes, edges: [], depth: 1 }) },
      summarizer: { summarize: async () => 'Operator prefers dark mode.' },
      provenanceStore,
      writeAuth: () => true,
    });

    const receipt = await service.recall({
      query: 'dark mode',
      sessionId: 's1',
      workspaceId: 'ws-1',
      persist: true,
    });

    expect(receipt.provenance.reason).toBe('stored');
    expect(receipt.provenance.written).toBe(true);
    expect(receipt.provenance.memoryId).toMatch(/^memory-recall-[0-9a-f]{32}$/u);
    const written = provenanceStore.write.mock.calls[0][0];
    expect(written.workspaceId).toBe('ws-1');
    expect(written.kind).toBe('inference');
    expect(written.source.runtimeId).toBe('memory-recall-pipeline');
    expect(written.source.eventIds).toEqual(expect.arrayContaining(['recall:chunk-1', 'graph:node-dark-mode']));
    expect(written.source.references.length).toBeGreaterThan(0);
  });

  it('surfaces store failures honestly instead of claiming success', async () => {
    const hybrid = buildHybrid(buildHybridResult({ sources: [crossSessionSource] }));
    const service = new MemoryRecallPipelineService({
      now: FIXED_NOW,
      hybridMemory: hybrid,
      provenanceStore: {
        write: () => {
          throw new Error('disk on fire');
        },
      },
      writeAuth: () => true,
    });

    const receipt = await service.recall({ query: 'dark mode', sessionId: 's1', persist: true });

    expect(receipt.provenance).toEqual({
      requested: true,
      written: false,
      memoryId: null,
      reason: 'store-error',
    });
    expect(receipt.warnings).toEqual(expect.arrayContaining([expect.stringContaining('disk on fire')]));
  });
});
