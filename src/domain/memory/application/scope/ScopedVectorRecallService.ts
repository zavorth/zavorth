/**
 * ScopedVectorRecallService - Hierarchical vector memory recall with scope namespacing.
 *
 * Implements Fase 1.6 of the Memory Scope architecture (ADR 0002).
 * Partitions vector collections by canonical scope hash to guarantee physical
 * and semantic isolation across projects, while allowing hierarchical ladder
 * recall from project anchor to personal profile.
 */

import { createHash } from 'node:crypto';
import type { MemoryScope } from '../../domain/scope/MemoryScope.js';
import { canonicalScopeId } from '../../domain/scope/MemoryScope.js';
import { recallScopeIds, writeScopeId } from '../../domain/scope/MemoryScopeLadder.js';
import { logger } from '../../../../logger.js';

export type ScopedVectorHit = {
  readonly text: string;
  readonly source: string;
  readonly sourcePath?: string;
  readonly chunkIndex: number;
  readonly relevance: number;
  readonly scopeId: string;
  readonly scopeLevel: 'anchor' | 'profile' | 'scoped';
  readonly ladderRank?: number;
};

export type ScopedVectorSearchOptions = {
  readonly scopeId?: string;
  readonly ladderScopes?: readonly string[];
  readonly limit?: number;
  readonly minRelevance?: number;
};

export type ScopedVectorSearchResult = {
  readonly hits: readonly ScopedVectorHit[];
  readonly totalDocuments: number;
  readonly ladderScopesConsulted: readonly string[];
};

export type ScopedVectorIndexOptions = {
  readonly tags?: readonly string[];
  readonly scopeId?: string;
};

export type ScopedVectorIndexResult = {
  readonly status: 'success' | 'partial' | 'error';
  readonly chunksIndexed: number;
  readonly scopeId: string;
  readonly scopeCollection: string;
};

export type ScopedVectorDeleteOptions = {
  readonly documentId?: string;
  readonly sourceFile?: string;
  readonly scopeId?: string;
};

export type ScopedVectorDeleteResult = {
  readonly status: 'success' | 'not_found' | 'error';
  readonly deletedCount: number;
};

export type ScopedVectorStatusResult = {
  readonly totalDocuments: number;
  readonly collectionsCount: number;
  readonly scopes: ReadonlyArray<{
    readonly scopeId: string;
    readonly collectionName: string;
    readonly documents: number;
  }>;
};

export interface IScopedVectorClient {
  search(query: string, options: ScopedVectorSearchOptions): Promise<ScopedVectorSearchResult>;
  index(filePath: string, options?: ScopedVectorIndexOptions): Promise<ScopedVectorIndexResult>;
  delete(options: ScopedVectorDeleteOptions): Promise<ScopedVectorDeleteResult>;
  status(options?: { scopeId?: string }): Promise<ScopedVectorStatusResult>;
}

export type ScopedVectorRecallOptions = {
  readonly limit?: number;
  readonly minRelevance?: number;
};

export type ScopedVectorRecallResult = {
  readonly query: string;
  readonly hits: readonly ScopedVectorHit[];
  readonly ladderScopes: readonly string[];
  readonly primaryScopeHits: number;
  readonly fallbackScopeHits: number;
  readonly totalSearched: number;
  readonly isolated: boolean;
};

/**
 * Computes deterministic 16-character SHA-256 hash for scope partitioning.
 */
export function scopeHash(canonicalScope: string): string {
  const normalized = String(canonicalScope || '').trim();
  return createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 16);
}

/**
 * Generates valid Chroma collection name partitioned by scope hash.
 * Complies with ChromaDB collection name format: ^[a-zA-Z0-9][a-zA-Z0-9_-]{1,61}[a-zA-Z0-9]$
 */
export function scopeCollectionName(canonicalScope: string): string {
  return `mnemos_${scopeHash(canonicalScope)}`;
}

export class ScopedVectorRecallService {
  constructor(
    private readonly vectorClient: IScopedVectorClient,
    private readonly ladderResolver: (scope: MemoryScope) => string[] = recallScopeIds,
  ) {}

  /**
   * Recalls vector memories using hierarchical ladder scoping.
   * Priority: Active Project Anchor -> Personal Profile.
   * Strict Isolation: Invariant check rejects any hit outside the ladder.
   */
  public async recall(
    query: string,
    currentScope: MemoryScope,
    options: ScopedVectorRecallOptions = {},
  ): Promise<ScopedVectorRecallResult> {
    const normalizedQuery = String(query || '').trim();
    if (!normalizedQuery) {
      return {
        query: '',
        hits: [],
        ladderScopes: [],
        primaryScopeHits: 0,
        fallbackScopeHits: 0,
        totalSearched: 0,
        isolated: true,
      };
    }

    const ladderScopes = this.ladderResolver(currentScope);
    const limit = Math.max(1, Math.min(Number(options.limit ?? 5), 20));
    const minRelevance = Math.max(0, Math.min(Number(options.minRelevance ?? 0.0), 1.0));

    const searchResult = await this.vectorClient.search(normalizedQuery, {
      ladderScopes,
      limit,
      minRelevance,
    });

    const primaryScopeId = ladderScopes[0] ?? canonicalScopeId(currentScope);
    const allowedScopesSet = new Set(ladderScopes);

    const verifiedHits: ScopedVectorHit[] = [];
    let primaryCount = 0;
    let fallbackCount = 0;

    for (const hit of searchResult.hits) {
      // Security Invariant: Drop any vector belonging to unapproved / adjacent scopes
      if (!allowedScopesSet.has(hit.scopeId)) {
        logger.warn(
          `[ScopedVectorRecallService] Cross-scope leak detected and prevented. Target: ${primaryScopeId}, Received: ${hit.scopeId}`,
        );
        continue;
      }

      verifiedHits.push(hit);
      if (hit.scopeId === primaryScopeId) {
        primaryCount += 1;
      } else {
        fallbackCount += 1;
      }
    }

    return {
      query: normalizedQuery,
      hits: Object.freeze(verifiedHits.slice(0, limit)),
      ladderScopes: Object.freeze(ladderScopes),
      primaryScopeHits: primaryCount,
      fallbackScopeHits: fallbackCount,
      totalSearched: searchResult.totalDocuments,
      isolated: true,
    };
  }

  /**
   * Indexes a file into the vector collection of the target memory scope.
   */
  public async indexFile(
    filePath: string,
    targetScope: MemoryScope,
    options: { tags?: readonly string[] } = {},
  ): Promise<ScopedVectorIndexResult> {
    const scopeId = writeScopeId(targetScope);
    return this.vectorClient.index(filePath, {
      scopeId,
      tags: options.tags,
    });
  }

  /**
   * Deletes memory chunks from the scoped vector collection.
   */
  public async deleteMemory(
    targetScope: MemoryScope,
    options: { documentId?: string; sourceFile?: string },
  ): Promise<ScopedVectorDeleteResult> {
    const scopeId = canonicalScopeId(targetScope);
    return this.vectorClient.delete({
      scopeId,
      documentId: options.documentId,
      sourceFile: options.sourceFile,
    });
  }

  /**
   * Inspects vault status for a specific scope or across all scopes.
   */
  public async inspectStatus(scope?: MemoryScope): Promise<ScopedVectorStatusResult> {
    const scopeId = scope ? canonicalScopeId(scope) : undefined;
    return this.vectorClient.status({ scopeId });
  }
}
