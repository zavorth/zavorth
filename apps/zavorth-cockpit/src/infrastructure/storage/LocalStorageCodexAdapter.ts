import type { CodexRepositoryPort } from '../../application/ports/CodexRepositoryPort';
import type { MemoryAnchor } from '../../domain/codex/MemoryAnchor';
import type { KnowledgeCorpusStore } from '../../domain/codex/KnowledgeCorpusStore';

const CODEX_ANCHORS_KEY = 'zavorth_cockpit_codex_anchors_v2';

export class LocalStorageCodexAdapter implements CodexRepositoryPort {
  public async loadCorpus(): Promise<KnowledgeCorpusStore> {
    return {
      corpusId: 'crp_sovereign_episteme',
      title: 'Zavorth Sovereign Epistemic Knowledge Vault',
      totalVectors: 1420,
      documents: [],
      lastOptimizedAt: Date.now(),
    };
  }

  public async loadAnchors(): Promise<readonly MemoryAnchor[]> {
    try {
      const raw = localStorage.getItem(CODEX_ANCHORS_KEY);
      if (!raw) return [];
      return JSON.parse(raw) as MemoryAnchor[];
    } catch {
      return [];
    }
  }

  public async saveAnchor(anchor: MemoryAnchor): Promise<void> {
    try {
      const anchors = await this.loadAnchors();
      const existing = anchors.findIndex((a) => a.anchorId === anchor.anchorId);
      const updated = existing >= 0 ? anchors.map((a, i) => (i === existing ? anchor : a)) : [anchor, ...anchors];
      localStorage.setItem(CODEX_ANCHORS_KEY, JSON.stringify(updated));
    } catch {
      // Storage fallback
    }
  }
}
