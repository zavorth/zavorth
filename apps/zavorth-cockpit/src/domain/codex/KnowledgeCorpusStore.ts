export interface CorpusDocument {
  readonly id: string;
  readonly path: string;
  readonly title: string;
  readonly tokenCount: number;
  readonly indexedChunks: number;
  readonly lastIndexedAt: number;
  readonly status: 'indexed' | 'stale' | 'pending';
}

export interface KnowledgeCorpusStore {
  readonly corpusId: string;
  readonly title: string;
  readonly totalVectors: number;
  readonly documents: readonly CorpusDocument[];
  readonly lastOptimizedAt: number;
}
