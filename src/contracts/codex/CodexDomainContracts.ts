/**
 * MNEMOS Codex Domain Contracts
 *
 * Core interfaces, types, and invariants defining the Codex Knowledge Subsystem.
 * Follows strict Clean Code and zero-any typing standards.
 */

export type CodexScopeMode = 'strict_sources' | 'sources_and_agent_web';

export type SourceDocumentStatus = 'pending' | 'indexing' | 'indexed' | 'failed' | 'disabled';

export type CitationClassification = 'supported' | 'contradicted' | 'insufficient_evidence';

export interface CodexWorkspace {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly scopeMode: CodexScopeMode;
  readonly tags: readonly string[];
  readonly sourceIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface SourceDocument {
  readonly id: string;
  readonly codexId: string;
  readonly title: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly casStoragePath: string;
  readonly status: SourceDocumentStatus;
  readonly chunkCount: number;
  readonly wordCount: number;
  /** Token count materialized after successful indexing. */
  readonly totalTokens?: number;
  readonly active: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly errorMessage?: string | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface DocumentChunk {
  readonly id: string;
  readonly codexId: string;
  readonly sourceId: string;
  readonly chunkIndex: number;
  readonly parentSectionTitle: string;
  readonly headingBreadcrumbs: readonly string[];
  readonly content: string;
  readonly tokenCount: number;
  readonly startLine: number;
  readonly endLine: number;
  readonly startTimestampMs?: number | null;
  readonly endTimestampMs?: number | null;
  readonly sha256: string;
  readonly createdAt: string;
}

export interface DocumentHierarchyNode {
  readonly id: string;
  readonly codexId: string;
  readonly sourceId: string;
  readonly parentNodeId?: string | null;
  readonly level: number;
  readonly title: string;
  readonly nodeType: 'document' | 'section' | 'table' | 'code' | 'equation' | 'paragraph';
  readonly startLine: number;
  readonly endLine: number;
  readonly childNodeIds: readonly string[];
}

export interface CitationEvidence {
  readonly id: string;
  readonly codexId: string;
  readonly sourceId: string;
  readonly chunkId: string;
  readonly claimText: string;
  readonly directQuote: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly startTimestampMs?: number | null;
  readonly endTimestampMs?: number | null;
  readonly entailmentScore: number;
  readonly classification: CitationClassification;
  readonly createdAt: string;
}

export interface LexicalSearchResult {
  readonly chunk: DocumentChunk;
  readonly source: SourceDocument;
  readonly score: number;
  readonly matchedTerms: readonly string[];
}

export interface CodexAuditLogEntry {
  readonly id: string;
  readonly codexId: string;
  readonly eventType: 'create' | 'update' | 'ingest' | 'delete' | 'query' | 'verify' | 'synthesize';
  readonly actor: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly timestamp: string;
}
