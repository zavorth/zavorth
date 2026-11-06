export type KnowledgeScope = 'workspace' | 'global' | 'ephemeral';

export class MemoryAnchor {
  public constructor(
    public readonly anchorId: string,
    public readonly title: string,
    public readonly snippet: string,
    public readonly scope: KnowledgeScope,
    public readonly confidenceScore: number,
    public readonly sourcePath?: string,
    public readonly indexedAt: string = new Date().toISOString(),
  ) {}
}
