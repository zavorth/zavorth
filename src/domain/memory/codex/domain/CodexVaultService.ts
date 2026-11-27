/**
 * Codex Vault Domain Service
 *
 * Coordinates CAS payload storage, relational metadata persistence,
 * AST chunking, multimodal ingestion, NLI citation verification,
 * dynamic multi-speaker audio rendering, and LLM-centered studio artifact synthesis.
 */

import crypto from 'node:crypto';
import type {
  CodexScopeMode,
  CodexWorkspace,
  DocumentChunk,
  LexicalSearchResult,
  SourceDocument,
} from '../../../../contracts/codex/CodexDomainContracts.js';
import type {
  AudioCastSpec,
  AudioOverviewSpec,
  StudioArtifact,
  StudioArtifactType,
} from '../../../../contracts/codex/CodexStudioContracts.js';
import type { ICasFileStore } from '../infrastructure/CasFileStore.js';
import type { ISqliteCodexDb } from '../infrastructure/SqliteCodexDb.js';
import { MultimodalIngestionService } from './MultimodalIngestionService.js';
import { CitationAttributionGate, type CitationGateAuditResult } from './CitationAttributionGate.js';
import { CodexStudioSynthesizer, type LlmStudioPromptRunner } from './CodexStudioSynthesizer.js';
import {
  PodcastScriptGenerator,
  type GeneratePodcastScriptOptions,
  type LlmScriptPromptRunner,
} from './PodcastScriptGenerator.js';
import {
  PodcastAudioSynthesizer,
  type IPodcastAudioEngine,
} from './PodcastAudioSynthesizer.js';

export interface IngestDocumentPayload {
  readonly codexId: string;
  readonly title: string;
  readonly content: string | Buffer;
  readonly originalFilename?: string;
  readonly mimeType?: string;
  readonly url?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export class CodexVaultService {
  private readonly casStore: ICasFileStore;
  private readonly db: ISqliteCodexDb;
  private readonly ingestionService: MultimodalIngestionService;
  private readonly citationGate: CitationAttributionGate;
  private readonly studioSynthesizer: CodexStudioSynthesizer;
  private readonly scriptGenerator: PodcastScriptGenerator;
  private readonly audioSynthesizer: PodcastAudioSynthesizer;

  public constructor(
    casStore: ICasFileStore,
    db: ISqliteCodexDb,
    options?: {
      ingestionService?: MultimodalIngestionService;
      citationGate?: CitationAttributionGate;
      studioSynthesizer?: CodexStudioSynthesizer;
      scriptGenerator?: PodcastScriptGenerator;
      audioEngine?: IPodcastAudioEngine;
    }
  ) {
    this.casStore = casStore;
    this.db = db;
    this.ingestionService = options?.ingestionService || new MultimodalIngestionService();
    this.citationGate = options?.citationGate || new CitationAttributionGate(db);
    this.studioSynthesizer = options?.studioSynthesizer || new CodexStudioSynthesizer();
    this.scriptGenerator = options?.scriptGenerator || new PodcastScriptGenerator();
    this.audioSynthesizer = new PodcastAudioSynthesizer(casStore, options?.audioEngine);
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

    const casResult = await this.casStore.storeBuffer(buffer);

    const sourceId = `src_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const originalFilename =
      payload.originalFilename || `${payload.title.toLowerCase().replace(/\s+/g, '_')}.txt`;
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
      const processed = await this.ingestionService.process({
        codexId: payload.codexId,
        sourceId,
        payload: buffer,
        mimeType,
        title: payload.title,
        url: payload.url,
      });

      this.db.insertChunks(processed.chunks);

      const words = processed.rawText.trim().split(/\s+/).filter(Boolean).length;
      this.db.updateSourceStatus(sourceId, 'indexed', processed.chunks.length, words, null);

      this.db.recordAuditEvent({
        codexId: payload.codexId,
        eventType: 'ingest',
        actor: 'system',
        details: {
          sourceId,
          title: payload.title,
          sha256: casResult.sha256,
          byteSize: casResult.byteSize,
          chunksIndexed: processed.chunks.length,
          mimeType: processed.mimeType,
        },
      });

      return {
        ...source,
        status: 'indexed',
        chunkCount: processed.chunks.length,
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

  public async verifyClaims(
    codexId: string,
    generatedText: string,
    sourceFilterIds?: readonly string[]
  ): Promise<CitationGateAuditResult> {
    const audit = await this.citationGate.verifyResponse(codexId, generatedText, sourceFilterIds);

    this.db.recordAuditEvent({
      codexId,
      eventType: 'verify',
      actor: 'system',
      details: {
        totalClaims: audit.totalClaims,
        supportedCount: audit.supportedCount,
        contradictedCount: audit.contradictedCount,
        insufficientCount: audit.insufficientCount,
      },
    });

    return audit;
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

  public async synthesizeArtifact(params: {
    readonly codexId: string;
    readonly artifactType: StudioArtifactType;
    readonly title: string;
    readonly instructions?: string;
    readonly llmRunner?: LlmStudioPromptRunner;
  }): Promise<StudioArtifact> {
    const codex = this.db.getWorkspace(params.codexId);
    if (!codex) {
      throw new Error(`Codex not found: ${params.codexId}`);
    }

    const sources = this.db.listSources(params.codexId, true);
    const chunks: DocumentChunk[] = [];
    for (const src of sources) {
      chunks.push(...this.db.getChunksForSource(src.id));
    }

    const draft = await this.studioSynthesizer.synthesize({
      codexId: params.codexId,
      codexTitle: codex.title,
      artifactType: params.artifactType,
      title: params.title,
      sources,
      chunks,
      instructions: params.instructions,
      llmRunner: params.llmRunner,
    });

    const savedArtifact = this.db.createArtifact(draft);

    this.db.recordAuditEvent({
      codexId: params.codexId,
      eventType: 'synthesize',
      actor: 'system',
      details: {
        artifactId: savedArtifact.id,
        artifactType: params.artifactType,
        title: params.title,
      },
    });

    return savedArtifact;
  }

  public async synthesizePodcast(params: {
    readonly codexId: string;
    readonly title?: string;
    readonly castSpec?: AudioCastSpec;
    readonly userInstructions?: string;
    readonly llmRunner?: LlmScriptPromptRunner;
    readonly options?: Partial<GeneratePodcastScriptOptions>;
  }): Promise<{ artifact: StudioArtifact; overviewSpec: AudioOverviewSpec }> {
    const codex = this.db.getWorkspace(params.codexId);
    if (!codex) {
      throw new Error(`Codex not found: ${params.codexId}`);
    }

    const sources = this.db.listSources(params.codexId, true);
    const chunks: DocumentChunk[] = [];
    for (const src of sources) {
      chunks.push(...this.db.getChunksForSource(src.id));
    }

    const script = await this.scriptGenerator.generate({
      codexTitle: codex.title,
      chunks,
      castSpec: params.castSpec,
      language: params.options?.language || 'auto',
      length: params.options?.length || 'medium',
      userInstructions: params.userInstructions,
      llmRunner: params.llmRunner,
    });

    const overviewSpec = await this.audioSynthesizer.renderPodcast(params.codexId, script);

    const artifact = this.db.createArtifact({
      id: overviewSpec.artifactId,
      codexId: params.codexId,
      artifactType: 'audio_overview',
      title: params.title || script.title,
      content: JSON.stringify(overviewSpec),
      format: 'json',
      sourceEvidenceIds: sources.map((s) => s.id),
      metadata: {
        totalDurationSeconds: overviewSpec.totalDurationSeconds,
        audioPath: overviewSpec.audioStoragePath,
        ...(overviewSpec.audioMimeType ? { audioMimeType: overviewSpec.audioMimeType } : {}),
        segmentCount: overviewSpec.segments.length,
        speakerCount: overviewSpec.cast.length,
      },
    });

    this.db.recordAuditEvent({
      codexId: params.codexId,
      eventType: 'synthesize',
      actor: 'system',
      details: {
        artifactId: artifact.id,
        artifactType: 'audio_overview',
        durationSec: overviewSpec.totalDurationSeconds,
        speakers: overviewSpec.cast.length,
      },
    });

    return {
      artifact,
      overviewSpec,
    };
  }

  public listArtifacts(codexId: string, type?: StudioArtifactType): readonly StudioArtifact[] {
    return this.db.listArtifacts(codexId, type);
  }

  public getArtifact(artifactId: string): StudioArtifact | null {
    return this.db.getArtifact(artifactId);
  }
}
