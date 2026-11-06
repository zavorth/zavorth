import { MemoryAnchor, KnowledgeScope } from './MemoryAnchor';

export class CodexAggregate {
  public constructor(
    public readonly anchors: ReadonlyArray<MemoryAnchor>,
    public readonly activeScope: KnowledgeScope,
    public readonly indexedFilesCount: number,
  ) {}

  public static initialize(): CodexAggregate {
    return new CodexAggregate([], 'workspace', 0);
  }

  public registerAnchor(anchor: MemoryAnchor): CodexAggregate {
    return new CodexAggregate(
      [anchor, ...this.anchors],
      this.activeScope,
      this.indexedFilesCount + 1,
    );
  }

  public filterByScope(scope: KnowledgeScope): ReadonlyArray<MemoryAnchor> {
    return this.anchors.filter((a) => a.scope === scope);
  }
}
