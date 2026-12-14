/**
 * Codex Facade
 *
 * Primary domain facade exposing MNEMOS Codex capabilities to the Zavorth harness,
 * autonomous agent tool catalogs, MCP servers, and Desktop UI.
 * Inherits from DomainFacadeBase to conform to the Zavorth Domain Kernel.
 */

import path from 'node:path';
import { resolveZavorthHomeDir } from '../../../shared/config/index.js';
import { DomainFacadeBase, type DomainSnapshot } from '../../../shared/kernel/DomainFacadeBase.js';
import type {
  CodexScopeMode,
  CodexWorkspace,
  LexicalSearchResult,
  SourceDocument,
} from '../../../contracts/codex/CodexDomainContracts.js';
import type {
  AudioCastSpec,
  AudioOverviewSpec,
  StudioArtifact,
  StudioArtifactType,
} from '../../../contracts/codex/CodexStudioContracts.js';
import { CodexVaultService, type IngestDocumentPayload } from './domain/CodexVaultService.js';
import { CasFileStore, type ICasFileStore } from './infrastructure/CasFileStore.js';
import { SqliteCodexDb, type ISqliteCodexDb } from './infrastructure/SqliteCodexDb.js';
import { MultimodalIngestionService } from './domain/MultimodalIngestionService.js';
import { CitationAttributionGate, type CitationGateAuditResult } from './domain/CitationAttributionGate.js';
import type { IMultimodalTranscriptionAdapter } from './domain/MultimodalTranscriptionAdapter.js';
import type { IPodcastAudioEngine } from './domain/PodcastAudioSynthesizer.js';
import type {
  GeneratePodcastScriptOptions,
  LlmScriptPromptRunner,
} from './domain/PodcastScriptGenerator.js';
import type { LlmStudioPromptRunner } from './domain/CodexStudioSynthesizer.js';

export interface CodexFacadeOptions {
  readonly storageDir?: string;
  readonly dbPath?: string;
  readonly casStore?: ICasFileStore;
  readonly db?: ISqliteCodexDb;
  readonly transcriptionAdapter?: IMultimodalTranscriptionAdapter;
  readonly audioEngine?: IPodcastAudioEngine;
  readonly now?: () => Date;
}

export type CodexDomainSnapshot = DomainSnapshot & {
  readonly metrics: {
    readonly totalCodices: number;
    readonly totalSources: number;
    readonly totalArtifacts: number;
  };
};

export class CodexFacade extends DomainFacadeBase<CodexDomainSnapshot> {
  private readonly casStore: ICasFileStore;
  private readonly db: ISqliteCodexDb;
  private readonly vaultService: CodexVaultService;

  public constructor(options: CodexFacadeOptions = {}) {
    super('codex', 'Codex', options.now);

    const defaultBaseDir = options.storageDir || path.join(resolveZavorthHomeDir(), 'codex');
    const defaultDbPath =
      options.dbPath || (options.storageDir === ':memory:' ? ':memory:' : path.join(defaultBaseDir, 'vault.db'));

    this.casStore = options.casStore || new CasFileStore(defaultBaseDir);
    this.db = options.db || new SqliteCodexDb(defaultDbPath);

    const ingestionService = new MultimodalIngestionService({
      transcriptionAdapter: options.transcriptionAdapter,
    });
    const citationGate = new CitationAttributionGate(this.db);

    this.vaultService = new CodexVaultService(this.casStore, this.db, {
      ingestionService,
      citationGate,
      audioEngine: options.audioEngine,
    });
  }

  public buildSnapshot(): CodexDomainSnapshot {
    const codices = this.vaultService.listCodices();
    let totalSources = 0;
    let totalArtifacts = 0;

    for (const codex of codices) {
      totalSources += this.vaultService.listSources(codex.id).length;
      totalArtifacts += this.vaultService.listArtifacts(codex.id).length;
    }

    const baseSnapshot = this.composeSnapshot({
      summary: `MNEMOS Codex managing ${codices.length} codices, ${totalSources} sources and ${totalArtifacts} artifacts.`,
      details: codices.map((c) => `Codex '${c.title}' (${c.scopeMode}): ${c.sourceIds.length} sources`),
      metrics: {
        totalCodices: codices.length,
        totalSources,
        totalArtifacts,
      },
    });

    return {
      ...baseSnapshot,
      metrics: {
        totalCodices: codices.length,
        totalSources,
        totalArtifacts,
      },
    };
  }

  // Workspace Lifecycle
  public createCodex(params: {
    readonly id?: string;
    readonly title: string;
    readonly description?: string;
    readonly scopeMode?: CodexScopeMode;
    readonly tags?: readonly string[];
    readonly metadata?: Readonly<Record<string, unknown>>;
  }): CodexWorkspace {
    return this.vaultService.createCodex(params);
  }

  public getCodex(id: string): CodexWorkspace | null {
    return this.vaultService.getCodex(id);
  }

  public listCodices(): readonly CodexWorkspace[] {
    return this.vaultService.listCodices();
  }

  public setScopeMode(codexId: string, scopeMode: CodexScopeMode): boolean {
    return this.vaultService.updateCodexScope(codexId, scopeMode);
  }

  public deleteCodex(codexId: string): boolean {
    return this.vaultService.deleteCodex(codexId);
  }

  // Ingestion & Sources
  public async ingestDocument(payload: IngestDocumentPayload): Promise<SourceDocument> {
    return this.vaultService.ingestDocument(payload);
  }

  public async ingestMedia(params: {
    readonly codexId: string;
    readonly title: string;
    readonly audioBuffer: Buffer;
    readonly mimeType: string;
  }): Promise<SourceDocument> {
    return this.vaultService.ingestDocument({
      codexId: params.codexId,
      title: params.title,
      content: params.audioBuffer,
      mimeType: params.mimeType,
      originalFilename: `${params.title.toLowerCase().replace(/\s+/g, '_')}.${params.mimeType.split('/')[1] || 'mp3'}`,
    });
  }

  public async ingestUrl(params: {
    readonly codexId: string;
    readonly title: string;
    readonly url: string;
  }): Promise<SourceDocument> {
    return this.vaultService.ingestDocument({
      codexId: params.codexId,
      title: params.title,
      content: params.url,
      mimeType: 'text/html',
      url: params.url,
    });
  }

  public listSources(codexId: string, activeOnly: boolean = false): readonly SourceDocument[] {
    return this.vaultService.listSources(codexId, activeOnly);
  }

  public getSource(sourceId: string): SourceDocument | null {
    return this.vaultService.getSource(sourceId);
  }

  public toggleSourceActive(sourceId: string, active: boolean): boolean {
    return this.vaultService.toggleSourceActive(sourceId, active);
  }

  public deleteSource(sourceId: string): boolean {
    return this.vaultService.deleteSource(sourceId);
  }

  // Retrieval
  public search(
    codexId: string,
    query: string,
    limit: number = 10,
    activeSourcesOnly: boolean = true
  ): readonly LexicalSearchResult[] {
    return this.vaultService.search(codexId, query, limit, activeSourcesOnly);
  }

  // Verification & Citations (NLI Gate)
  public async verifyClaims(
    codexId: string,
    generatedText: string,
    sourceFilterIds?: readonly string[]
  ): Promise<CitationGateAuditResult> {
    return this.vaultService.verifyClaims(codexId, generatedText, sourceFilterIds);
  }

  // Studio Artifacts & Podcast Synthesis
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
    return this.vaultService.createArtifact(params);
  }

  public async synthesizeArtifact(params: {
    readonly codexId: string;
    readonly artifactType: StudioArtifactType;
    readonly title: string;
    readonly instructions?: string;
    readonly llmRunner?: LlmStudioPromptRunner;
  }): Promise<StudioArtifact> {
    return this.vaultService.synthesizeArtifact(params);
  }

  public async synthesizePodcast(params: {
    readonly codexId: string;
    readonly title?: string;
    readonly castSpec?: AudioCastSpec;
    readonly userInstructions?: string;
    readonly llmRunner?: LlmScriptPromptRunner;
    readonly options?: Partial<GeneratePodcastScriptOptions>;
  }): Promise<{ artifact: StudioArtifact; overviewSpec: AudioOverviewSpec }> {
    return this.vaultService.synthesizePodcast(params);
  }

  public listArtifacts(codexId: string, type?: StudioArtifactType): readonly StudioArtifact[] {
    return this.vaultService.listArtifacts(codexId, type);
  }

  public getArtifact(artifactId: string): StudioArtifact | null {
    return this.vaultService.getArtifact(artifactId);
  }

  public close(): void {
    this.db.close();
  }
}
