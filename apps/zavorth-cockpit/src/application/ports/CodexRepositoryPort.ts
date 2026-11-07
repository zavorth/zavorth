import type { MemoryAnchor } from '../../domain/codex/MemoryAnchor';
import type { KnowledgeCorpusStore } from '../../domain/codex/KnowledgeCorpusStore';

export interface CodexRepositoryPort {
  loadCorpus(): Promise<KnowledgeCorpusStore>;
  loadAnchors(): Promise<readonly MemoryAnchor[]>;
  saveAnchor(anchor: MemoryAnchor): Promise<void>;
}
