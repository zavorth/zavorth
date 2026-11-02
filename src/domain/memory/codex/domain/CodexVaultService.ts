/**
 * Codex Vault Domain Service
 *
 * Coordinates CAS payload storage, relational metadata persistence,
 * chunking, lexical indexing, and lifecycle management for Codices.
 */

import crypto from 'node:crypto';
import type {
  CodexScopeMode,
  CodexWorkspace,
  DocumentChunk,
  LexicalSearchResult,
  SourceDocument,
} from '../../../../contracts/codex/CodexDomainContracts.js';
import type { StudioArtifact, StudioArtifactType } from '../../../../contracts/codex/CodexStudioContracts.js';
import type { ICasFileStore } from '../infrastructure/CasFileStore.js';
import type { ISqliteCodexDb } from '../infrastructure/SqliteCodexDb.js';

export interface IngestDocumentPayload {
  readonly codexId: string;
  readonly title: string;
  readonly content: string | Buffer;
  readonly originalFilename?: string;
  readonly mimeType?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export class CodexVaultService {
  private readonly casStore: ICasFileStore;
  private readonly db: ISqliteCodexDb;

  public constructor(casStore: ICasFileStore, db: ISqliteCodexDb) {
    this.casStore = casStore;
    this.db = db;
  }

  public createCodex(params: {
    readonly id?: string;
    readonly title: string;
    readonly description?: string;
    readonly scopeMode?: CodexScopeMode;
    readonly tags?: readonly string[];
    readonly metadata?: Readonly<Record<string, unknown>>;
  }): CodexWorkspace {
    const codexId = params.id || `codex_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const workspace = this.db.createWorkspace({
      id: codexId,
      title: params.title.trim(),
      description: params.description || '',
      scopeMode: params.scopeMode || 'strict_sources',
      tags: params.tags || [],
      metadata: params.metadata || {},
    });

    this.db.recordAuditEvent({
      codexId,
      eventType: 'create',
      actor: 'system',
      details: { title: workspace.title, scopeMode: workspace.scopeMode },
    });

    return workspace;
  }

  public getCodex(id: string): CodexWorkspace | null {
    return this.db.getWorkspace(id);
  }

  public listCodices(): readonly CodexWorkspace[] {
    return this.db.listWorkspaces();
  }

  public updateCodexScope(id: string, scopeMode: CodexScopeMode): boolean {
    const success = this.db.updateWorkspaceScope(id, scopeMode);
    if (success) {
      this.db.recordAuditEvent({
        codexId: id,
        eventType: 'update',
        actor: 'user',
        details: { updatedField: 'scopeMode', newValue: scopeMode },
      });
    }
    return success;
  }

  public deleteCodex(id: string): boolean {
    const success = this.db.deleteWorkspace(id);
    if (success) {
      this.db.recordAuditEvent({
        codexId: id,
        eventType: 'delete',
        actor: 'user',
        details: { deletedCodexId: id },
      });
    }
    return success;
  }

  public async ingestDocument(payload: IngestDocumentPayload): Promise<SourceDocument> {
    const codex = this.db.getWorkspace(payload.codexId);
    if (!codex) {
      throw new Error(`Codex not found with ID: ${payload.codexId}`);
    }

    const buffer = Buffer.isBuffer(payload.content)
      ? payload.content
      : Buffer.from(payload.content, 'utf-8');

    const textContent = buffer.toString('utf-8');
    const casResult = await this.casStore.storeBuffer(buffer);

    const sourceId = `src_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const originalFilename = payload.originalFilename || `${payload.title.toLowerCase().replace(/\s+/g, '_')}.txt`;
    const mimeType = payload.mimeType || 'text/plain';

    const source = this.db.createSource({
      id: sourceId,
      codexId: payload.codexId,
      title: payload.title.trim(),
      originalFilename,
      mimeType,
      byteSize: casResult.byteSize,
      sha256: casResult.sha256,
      casStoragePath: casResult.relativePath,
      status: 'indexing',
      chunkCount: 0,
      wordCount: 0,
      active: true,
      metadata: payload.metadata || {},
    });

    try {
      const chunks = this.createBaselineChunks(payload.codexId, sourceId, textContent);
      this.db.insertChunks(chunks);

      const words = textContent.trim().split(/\s+/).filter(Boolean).length;
      this.db.updateSourceStatus(sourceId, 'indexed', chunks.length, words, null);

      this.db.recordAuditEvent({
        codexId: payload.codexId,
        eventType: 'ingest',
        actor: 'system',
        details: {
          sourceId,
          title: payload.title,
          sha256: casResult.sha256,
          byteSize: casResult.byteSize,
          chunksIndexed: chunks.length,
        },
      });

      return {
        ...source,
        status: 'indexed',
        chunkCount: chunks.length,
        wordCount: words,
      };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      this.db.updateSourceStatus(sourceId, 'failed', 0, 0, errorMsg);
      throw error;
    }
  }

  public listSources(codexId: string, activeOnly: boolean = false): readonly SourceDocument[] {
    return this.db.listSources(codexId, activeOnly);
  }

  public getSource(sourceId: string): SourceDocument | null {
    return this.db.getSource(sourceId);
  }

  public toggleSourceActive(sourceId: string, active: boolean): boolean {
    return this.db.toggleSourceActive(sourceId, active);
  }

  public deleteSource(sourceId: string): boolean {
    return this.db.deleteSource(sourceId);
  }

  public search(
    codexId: string,
    query: string,
    limit: number = 10,
    activeSourcesOnly: boolean = true
  ): readonly LexicalSearchResult[] {
    return this.db.searchLexical(codexId, query, limit, activeSourcesOnly);
  }

  public createArtifact(params: {
    readonly id?: string;
    readonly codexId: string;
    readonly artifactType: StudioArtifactType;
    readonly title: string;
    readonly content: string;
    readonly format: 'markdown' | 'mermaid' | 'json' | 'audio/mp3' | 'audio/wav';
    readonly sourceEvidenceIds?: readonly string[];
    readonly metadata?: Readonly<Record<string, unknown>>;
  }): StudioArtifact {
    const artifactId = params.id || `art_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const artifact = this.db.createArtifact({
      id: artifactId,
      codexId: params.codexId,
      artifactType: params.artifactType,
      title: params.title,
      content: params.content,
      format: params.format,
      sourceEvidenceIds: params.sourceEvidenceIds || [],
      metadata: params.metadata || {},
    });

    this.db.recordAuditEvent({
      codexId: params.codexId,
      eventType: 'synthesize',
      actor: 'system',
      details: { artifactId, artifactType: params.artifactType, title: params.title },
    });

    return artifact;
  }

  public listArtifacts(codexId: string, type?: StudioArtifactType): readonly StudioArtifact[] {
    return this.db.listArtifacts(codexId, type);
  }

  public getArtifact(artifactId: string): StudioArtifact | null {
    return this.db.getArtifact(artifactId);
  }

  private createBaselineChunks(codexId: string, sourceId: string, text: string): readonly DocumentChunk[] {
    const lines = text.split(/\r?\n/);
    const chunks: DocumentChunk[] = [];
    const chunkSizeLines = 25;
    let currentSection = 'General';

    for (let i = 0; i < lines.length; i += chunkSizeLines) {
      const slice = lines.slice(i, i + chunkSizeLines);
      for (const line of slice) {
        const headerMatch = line.match(/^#{1,3}\s+(.+)$/);
        if (headerMatch) {
          currentSection = headerMatch[1].trim();
        }
      }

      const content = slice.join('\n').trim();
      if (!content) continue;

      const chunkHash = crypto.createHash('sha256').update(content).digest('hex');
      const startLine = i + 1;
      const endLine = Math.min(i + chunkSizeLines, lines.length);
      const tokenCount = Math.round(content.length / 4);

      chunks.push({
        id: `chk_${sourceId}_${chunks.length + 1}`,
        codexId,
        sourceId,
        chunkIndex: chunks.length,
        parentSectionTitle: currentSection,
        headingBreadcrumbs: [currentSection],
        content,
        tokenCount,
        startLine,
        endLine,
        startTimestampMs: null,
        endTimestampMs: null,
        sha256: chunkHash,
        createdAt: new Date().toISOString(),
      });
    }

    return chunks;
  }
}
