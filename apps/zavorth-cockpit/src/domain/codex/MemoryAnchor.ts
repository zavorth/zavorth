export type AnchorCategory = 'architecture' | 'domain_rule' | 'convention' | 'fact' | 'preference';

export interface MemoryAnchor {
  readonly anchorId: string;
  readonly category: AnchorCategory;
  readonly title: string;
  readonly snippet: string;
  readonly confidenceScore: number;
  readonly sourceDocument: string;
  readonly embeddingDimension: number;
  readonly createdAt: number;
  readonly lastAccessedAt: number;
}

export function createMemoryAnchor(
  category: AnchorCategory,
  title: string,
  snippet: string,
  sourceDocument: string,
  options: { confidenceScore?: number; embeddingDimension?: number } = {},
): MemoryAnchor {
  return {
    anchorId: `anc_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`,
    category,
    title,
    snippet,
    confidenceScore: options.confidenceScore ?? 0.94,
    sourceDocument,
    embeddingDimension: options.embeddingDimension ?? 1536,
    createdAt: Date.now(),
    lastAccessedAt: Date.now(),
  };
}
