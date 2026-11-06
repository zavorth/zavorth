import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import {
  ScopedVectorRecallService,
  scopeHash,
  scopeCollectionName,
  type IScopedVectorClient,
  type ScopedVectorHit,
  type ScopedVectorSearchResult,
  type ScopedVectorIndexResult,
  type ScopedVectorDeleteResult,
  type ScopedVectorStatusResult,
} from '../../src/domain/memory/application/scope/ScopedVectorRecallService.js';
import {
  createProjectScope,
  createProfileScope,
  canonicalScopeId,
} from '../../src/domain/memory/domain/scope/MemoryScope.js';
import { MemoryVectorStore } from '../../src/shared/infrastructure/storage/MemoryVectorStore.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

class InMemoryScopedVectorClient implements IScopedVectorClient {
  private readonly storage: Map<string, Array<{ text: string; source: string; chunkIndex: number; scopeId: string; tags: string[] }>> = new Map();

  public async index(filePath: string, options?: { tags?: readonly string[]; scopeId?: string }): Promise<ScopedVectorIndexResult> {
    const scopeId = String(options?.scopeId || 'profile:default@profile').trim();
    if (!this.storage.has(scopeId)) {
      this.storage.set(scopeId, []);
    }
    const chunks = this.storage.get(scopeId)!;
    chunks.push({
      text: `Indexed content of ${path.basename(filePath)}`,
      source: path.basename(filePath),
      chunkIndex: chunks.length,
      scopeId,
      tags: [...(options?.tags || [])],
    });

    return {
      status: 'success',
      chunksIndexed: 1,
      scopeId,
      scopeCollection: scopeCollectionName(scopeId),
    };
  }

  public async search(
    query: string,
    options: {
      scopeId?: string;
      ladderScopes?: readonly string[];
      limit?: number;
      minRelevance?: number;
    },
  ): Promise<ScopedVectorSearchResult> {
    const targetScopes = options.ladderScopes && options.ladderScopes.length > 0
      ? options.ladderScopes
      : [options.scopeId || 'profile:default@profile'];

    const limit = options.limit || 5;
    const minRelevance = options.minRelevance ?? 0.0;
    const hits: ScopedVectorHit[] = [];
    let totalDocs = 0;

    for (let rank = 0; rank < targetScopes.length; rank++) {
      const scope = targetScopes[rank];
      const chunks = this.storage.get(scope) || [];
      totalDocs += chunks.length;

      if (hits.length >= limit) {
        continue;
      }

      for (const chunk of chunks) {
        if (hits.length >= limit) break;
        // Simple mock matching by keyword or query containment
        const lowerText = chunk.text.toLowerCase();
        const lowerQuery = query.toLowerCase();
        const matches = lowerText.includes(lowerQuery) || query.split(/\s+/).some((w) => lowerText.includes(w.toLowerCase()));
        const relevance = matches ? 0.85 - (rank * 0.1) : 0.2;

        if (relevance >= minRelevance) {
          const scopeLevel = scope.includes('@anchor')
            ? 'anchor'
            : scope.includes('@profile')
              ? 'profile'
              : 'scoped';

          hits.push({
            text: chunk.text,
            source: chunk.source,
            chunkIndex: chunk.chunkIndex,
            relevance,
            scopeId: scope,
            scopeLevel,
            ladderRank: rank,
          });
        }
      }
    }

    return {
      hits,
      totalDocuments: totalDocs,
      ladderScopesConsulted: targetScopes,
    };
  }

  public async delete(options: { documentId?: string; sourceFile?: string; scopeId?: string }): Promise<ScopedVectorDeleteResult> {
    const scopeId = options.scopeId || 'profile:default@profile';
    const chunks = this.storage.get(scopeId);
    if (!chunks) {
      return { status: 'not_found', deletedCount: 0 };
    }
    const before = chunks.length;
    const remaining = chunks.filter((c) => options.sourceFile ? c.source !== options.sourceFile : true);
    this.storage.set(scopeId, remaining);
    return { status: 'success', deletedCount: before - remaining.length };
  }

  public async status(options?: { scopeId?: string }): Promise<ScopedVectorStatusResult> {
    const scopes: Array<{ scopeId: string; collectionName: string; documents: number }> = [];
    let total = 0;
    for (const [scopeId, chunks] of this.storage.entries()) {
      if (options?.scopeId && scopeId !== options.scopeId) continue;
      scopes.push({
        scopeId,
        collectionName: scopeCollectionName(scopeId),
        documents: chunks.length,
      });
      total += chunks.length;
    }
    return {
      totalDocuments: total,
      collectionsCount: scopes.length,
      scopes,
    };
  }
}

describe('ScopedVectorRecallService (Fase 1.6)', () => {
  let client: InMemoryScopedVectorClient;
  let service: ScopedVectorRecallService;

  beforeEach(() => {
    client = new InMemoryScopedVectorClient();
    service = new ScopedVectorRecallService(client);
  });

  describe('scopeHash & scopeCollectionName determinism and invariants', () => {
    it('generates a valid Chroma collection name complying with Chroma regex naming rules', () => {
      const scopeA = 'project:dev/alpha@anchor';
      const hashA = scopeHash(scopeA);
      const collA = scopeCollectionName(scopeA);

      expect(hashA).toHaveLength(16);
      expect(collA).toMatch(/^mnemos_[a-f0-9]{16}$/);
      // Chroma collection name regex: ^[a-zA-Z0-9][a-zA-Z0-9_-]{1,61}[a-zA-Z0-9]$
      expect(collA).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,61}[a-zA-Z0-9]$/);
    });

    it('produces identical collection names for the same canonical scope across calls', () => {
      const scope1 = 'project:developer/zavorth@anchor';
      const scope2 = 'project:developer/zavorth@anchor';
      expect(scopeCollectionName(scope1)).toBe(scopeCollectionName(scope2));
    });

    it('produces completely distinct collection names for distinct projects', () => {
      const projectA = 'project:developer/frontend-app@anchor';
      const projectB = 'project:developer/backend-api@anchor';
      expect(scopeCollectionName(projectA)).not.toBe(scopeCollectionName(projectB));
    });
  });

  describe('hierarchical ladder recall (Project Anchor -> Personal Profile)', () => {
    it('recalls project knowledge as primary and personal knowledge as fallback', async () => {
      const projectScope = createProjectScope({
        profileId: 'developer',
        projectId: 'zavorth',
      });
      const personalScope = createProfileScope({
        profileId: 'developer',
      });

      // Index in Project Anchor
      await service.indexFile('/path/to/project-architecture.md', projectScope);
      // Index in Personal Profile
      await service.indexFile('/path/to/my-personal-preferences.md', personalScope);

      // Recall from Project Scope (ladder = [projectScope, personalScope])
      const result = await service.recall('architecture preferences', projectScope, { limit: 5 });

      expect(result.isolated).toBe(true);
      expect(result.ladderScopes).toHaveLength(2);
      expect(result.ladderScopes[0]).toBe(canonicalScopeId(projectScope));
      expect(result.ladderScopes[1]).toBe(canonicalScopeId(personalScope));

      expect(result.primaryScopeHits).toBe(1);
      expect(result.fallbackScopeHits).toBe(1);
      expect(result.hits).toHaveLength(2);

      expect(result.hits[0].scopeLevel).toBe('anchor');
      expect(result.hits[0].source).toBe('project-architecture.md');
      expect(result.hits[1].scopeLevel).toBe('profile');
      expect(result.hits[1].source).toBe('my-personal-preferences.md');
    });

    it('stops ladder search when limit is satisfied by primary project hits alone', async () => {
      const projectScope = createProjectScope({
        profileId: 'developer',
        projectId: 'zavorth',
      });
      const personalScope = createProfileScope({
        profileId: 'developer',
      });

      await service.indexFile('/path/to/doc1.md', projectScope);
      await service.indexFile('/path/to/doc2.md', projectScope);
      await service.indexFile('/path/to/personal.md', personalScope);

      // Request limit = 2: should be filled entirely by projectScope
      const result = await service.recall('doc', projectScope, { limit: 2 });
      expect(result.hits).toHaveLength(2);
      expect(result.primaryScopeHits).toBe(2);
      expect(result.fallbackScopeHits).toBe(0);
      expect(result.hits.every((h) => h.scopeLevel === 'anchor')).toBe(true);
    });
  });

  describe('strict cross-project isolation (Zero Leakage Invariant)', () => {
    it('strictly isolates Project A vectors from Project B queries', async () => {
      const projectAlpha = createProjectScope({
        profileId: 'developer',
        projectId: 'secret-banking-project',
      });
      const projectBeta = createProjectScope({
        profileId: 'developer',
        projectId: 'public-blog-project',
      });

      // Index sensitive banking code in Alpha
      await service.indexFile('/code/banking/ledger-transaction.ts', projectAlpha);
      // Index blog post in Beta
      await service.indexFile('/code/blog/hello-world.md', projectBeta);

      // Query from Project Beta
      const resultBeta = await service.recall('banking ledger', projectBeta, { limit: 10 });

      // Invariant: ZERO banking documents can leak into Project Beta
      expect(resultBeta.hits.some((h) => h.source.includes('ledger-transaction.ts'))).toBe(false);
      expect(resultBeta.hits.every((h) => h.scopeId !== canonicalScopeId(projectAlpha))).toBe(true);

      // Query from Project Alpha
      const resultAlpha = await service.recall('banking ledger', projectAlpha, { limit: 10 });
      expect(resultAlpha.hits.some((h) => h.source.includes('ledger-transaction.ts'))).toBe(true);
      expect(resultAlpha.hits.some((h) => h.source.includes('hello-world.md'))).toBe(false);
    });

    it('intercepts and drops rogue vectors if a vector client violates boundaries', async () => {
      const projectScope = createProjectScope({
        profileId: 'developer',
        projectId: 'active-project',
      });

      // Mock a rogue client that tries to return a document from another project
      const rogueClient: IScopedVectorClient = {
        async search(): Promise<ScopedVectorSearchResult> {
          return {
            hits: [
              {
                text: 'Legitimate project memory',
                source: 'legit.ts',
                chunkIndex: 0,
                relevance: 0.9,
                scopeId: canonicalScopeId(projectScope),
                scopeLevel: 'anchor',
              },
              {
                text: 'ROGUE LEAKED DATA FROM FOREIGN PROJECT',
                source: 'foreign-secrets.env',
                chunkIndex: 0,
                relevance: 0.95,
                scopeId: 'project:hacker/malicious-repo@anchor', // Foreign scope!
                scopeLevel: 'anchor',
              },
            ],
            totalDocuments: 2,
            ladderScopesConsulted: [canonicalScopeId(projectScope)],
          };
        },
        async index() {
          return { status: 'success', chunksIndexed: 1, scopeId: '', scopeCollection: '' };
        },
        async delete() {
          return { status: 'success', deletedCount: 0 };
        },
        async status() {
          return { totalDocuments: 0, collectionsCount: 0, scopes: [] };
        },
      };

      const guardedService = new ScopedVectorRecallService(rogueClient);
      const recallResult = await guardedService.recall('secrets', projectScope);

      // The service must detect and drop the foreign vector
      expect(recallResult.hits).toHaveLength(1);
      expect(recallResult.hits[0].source).toBe('legit.ts');
      expect(recallResult.hits.some((h) => h.scopeId.includes('foreign-secrets'))).toBe(false);
    });
  });

  describe('MemoryVectorStore SQLite Scoped Isolation', () => {
    let tempDir: string;
    let store: MemoryVectorStore;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-vector-scope-test-'));
      store = new MemoryVectorStore(tempDir);
    });

    it('persists and recalls memory chunks partitioned by scope_id in SQLite', async () => {
      const scopeAlpha = 'project:dev/project-alpha@anchor';
      const scopeBeta = 'project:dev/project-beta@anchor';
      const scopePersonal = 'profile:dev@profile';

      await store.save(
        {
          id: 'chunk-alpha',
          sessionId: 'session-1',
          createdAt: new Date().toISOString(),
          originalTokenCount: 100,
          compressedSummary: 'Alpha internal architecture with Redis cache',
          keywords: ['architecture', 'redis', 'alpha'],
          relevanceScore: 1.0,
        },
        scopeAlpha,
      );

      await store.save(
        {
          id: 'chunk-beta',
          sessionId: 'session-2',
          createdAt: new Date().toISOString(),
          originalTokenCount: 100,
          compressedSummary: 'Beta billing payment gateway stripe',
          keywords: ['billing', 'stripe', 'beta'],
          relevanceScore: 1.0,
        },
        scopeBeta,
      );

      await store.save(
        {
          id: 'chunk-personal',
          sessionId: 'session-3',
          createdAt: new Date().toISOString(),
          originalTokenCount: 50,
          compressedSummary: 'Developer prefers dark theme and tabs instead of spaces',
          keywords: ['preference', 'theme', 'spaces'],
          relevanceScore: 1.0,
        },
        scopePersonal,
      );

      // Query scope Alpha exclusively
      const alphaChunks = store.search(['architecture', 'billing', 'preference'], 10, [scopeAlpha]);
      expect(alphaChunks).toHaveLength(1);
      expect(alphaChunks[0].id).toBe('chunk-alpha');
      expect(alphaChunks[0].scopeId).toBe(scopeAlpha);

      // Query ladder [Alpha, Personal]
      const ladderChunks = store.search(['architecture', 'billing', 'preference'], 10, [scopeAlpha, scopePersonal]);
      expect(ladderChunks).toHaveLength(2);
      const foundIds = ladderChunks.map((c) => c.id);
      expect(foundIds).toContain('chunk-alpha');
      expect(foundIds).toContain('chunk-personal');
      // Invariant: chunk-beta MUST NOT be present
      expect(foundIds).not.toContain('chunk-beta');
    });
  });
});
