import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { z } from 'zod';
import { config } from '../../../shared/config/index.js';
import { CodexFacade } from '../../memory/codex/CodexFacade.js';
import {
  AudioSynthesisUnavailableError,
  detectAudioContainerMime,
  type IPodcastAudioEngine,
} from '../../memory/codex/domain/PodcastAudioSynthesizer.js';
import { CasFileStore, type ICasFileStore } from '../../memory/codex/infrastructure/CasFileStore.js';
import { SqliteCodexDb, type ISqliteCodexDb } from '../../memory/codex/infrastructure/SqliteCodexDb.js';
import type {
  CodexScopeMode,
  LexicalSearchResult,
  SourceDocument,
} from '../../../contracts/codex/CodexDomainContracts.js';
import type {
  AudioCastSpec,
  AudioOverviewSpec,
  StudioArtifact,
  StudioArtifactType,
} from '../../../contracts/codex/CodexStudioContracts.js';
import { ZavorthLlmRuntimeService } from '../../providers/application/services/ZavorthLlmRuntimeService.js';
import { DynamicModelCatalogService } from '../../providers/catalog/DynamicModelCatalogService.js';
import { UNIVERSAL_PROVIDER_CATALOG } from '../../providers/catalog/UniversalProviderCatalog.js';
import { ProviderConfigService } from '../../providers/application/services/ProviderConfigService.js';
import { SearchQueryService } from '../../ecosystem/application/SearchQueryService.js';
import { logger } from '../../../logger.js';

export type CodexTone = 'concise' | 'executive' | 'detailed';
export type CodexLanguage = 'pt' | 'en' | 'es' | 'fr';

export interface CodexWorkspaceView {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly scopeMode: CodexScopeMode;
  readonly tags: readonly string[];
  readonly sourceIds: readonly string[];
  readonly sourceCount: number;
  readonly artifactCount: number;
  readonly tone: CodexTone;
  readonly language: CodexLanguage;
  readonly customInstructions: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CodexSourceView {
  readonly id: string;
  readonly codexId: string;
  readonly title: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly casStoragePath: string;
  readonly status: SourceDocument['status'];
  readonly chunkCount: number;
  readonly wordCount: number;
  readonly totalTokens: number;
  readonly isActive: boolean;
  readonly contentPreview: string;
  readonly aiSummary: string;
  readonly fullContent: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CodexCitationView {
  readonly index: number;
  readonly pill: string;
  readonly sourceId: string;
  readonly sourceTitle: string;
  readonly chunkId?: string;
  readonly lines?: string;
  readonly quote: string;
  readonly classification?: 'supported' | 'contradicted' | 'insufficient_evidence' | 'web';
  readonly entailmentScore?: number;
  readonly url?: string;
}

export interface CodexMessageView {
  readonly id: string;
  readonly codexId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly citations: readonly CodexCitationView[];
  readonly scopeMode?: CodexScopeMode;
  readonly modelName?: string | null;
  readonly reasoningEffort?: string | null;
  readonly timestamp: string;
}

export interface CodexArtifactView {
  readonly id: string;
  readonly codexId: string;
  readonly artifactType: StudioArtifactType;
  readonly title: string;
  readonly format: StudioArtifact['format'];
  readonly content: string;
  readonly sourceEvidenceIds: readonly string[];
  readonly durationLabel?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export interface CodexModelOption {
  readonly id: string;
  readonly label: string;
  readonly providerId: string;
  readonly providerLabel: string;
}

export interface CodexWebSearchHit {
  readonly title: string;
  readonly url: string;
  readonly snippet: string;
}

export type CodexLlmRunner = (
  systemPrompt: string,
  userPrompt: string,
  options?: {
    readonly modelName?: string;
    readonly reasoningEffort?: string;
  },
) => Promise<string>;

export type CodexWebSearchRunner = (
  query: string,
  limit?: number,
) => Promise<readonly CodexWebSearchHit[]>;

export interface GatewayCodexControlDeps {
  readonly storageDir?: string;
  readonly dbPath?: string;
  readonly facade?: CodexFacade;
  readonly casStore?: ICasFileStore;
  readonly db?: ISqliteCodexDb;
  readonly llmRunner?: CodexLlmRunner;
  readonly webSearch?: CodexWebSearchRunner;
  readonly listModels?: () => Promise<readonly CodexModelOption[]>;
  readonly allowPrivateUrls?: boolean;
  readonly requireLlmForArtifacts?: boolean;
  readonly sendEvent?: (type: string, payload: unknown) => void;
  /**
   * Audio renderer used by podcast artifacts. Production leaves it unset so
   * the Codex domain picks the configured TTS provider; tests inject a
   * deterministic WAV engine instead of depending on host speech support.
   */
  readonly audioEngine?: IPodcastAudioEngine;
}

type HandlerOutcome =
  | { readonly ok: true; readonly result: unknown }
  | { readonly ok: false; readonly code: string; readonly message: string };

interface WorkspacePrefsRecord {
  readonly title?: string;
  readonly description?: string;
  readonly tags?: readonly string[];
  readonly tone?: CodexTone;
  readonly language?: CodexLanguage;
  readonly customInstructions?: string;
}

const createCodexSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().optional(),
  scopeMode: z.enum(['strict_sources', 'sources_and_agent_web']).optional(),
  tags: z.array(z.string()).optional(),
  tone: z.enum(['concise', 'executive', 'detailed']).optional(),
  language: z.enum(['pt', 'en', 'es', 'fr']).optional(),
  customInstructions: z.string().optional(),
});

const getCodexSchema = z.object({
  codexId: z.string().trim().min(1),
});

const updateCodexSchema = z.object({
  codexId: z.string().trim().min(1),
  title: z.string().trim().min(1).optional(),
  description: z.string().optional(),
  scopeMode: z.enum(['strict_sources', 'sources_and_agent_web']).optional(),
  tags: z.array(z.string()).optional(),
  tone: z.enum(['concise', 'executive', 'detailed']).optional(),
  language: z.enum(['pt', 'en', 'es', 'fr']).optional(),
  customInstructions: z.string().optional(),
});

const deleteCodexSchema = z.object({
  codexId: z.string().trim().min(1),
});

const listSourcesSchema = z.object({
  codexId: z.string().trim().min(1),
  activeOnly: z.boolean().optional(),
});

const getSourceSchema = z.object({
  sourceId: z.string().trim().min(1),
});

const addSourceSchema = z.object({
  codexId: z.string().trim().min(1),
  title: z.string().trim().optional(),
  content: z.string().optional(),
  contentBase64: z.string().optional(),
  filePath: z.string().trim().optional(),
  url: z.string().trim().optional(),
  mimeType: z.string().trim().optional(),
  originalFilename: z.string().trim().optional(),
});

const toggleSourceSchema = z.object({
  codexId: z.string().trim().optional(),
  sourceId: z.string().trim().min(1),
  active: z.boolean().optional(),
});

const deleteSourceSchema = z.object({
  codexId: z.string().trim().optional(),
  sourceId: z.string().trim().min(1),
});

const queryCodexSchema = z.object({
  codexId: z.string().trim().min(1),
  query: z.string().trim().min(1),
  modelName: z.string().trim().optional(),
  reasoningEffort: z.string().trim().optional(),
  limit: z.number().int().min(1).max(30).optional(),
});

const listArtifactsSchema = z.object({
  codexId: z.string().trim().min(1),
  type: z
    .enum([
      'audio_overview',
      'slide_deck',
      'mind_map',
      'report',
      'flashcards',
      'quiz',
      'data_table',
    ])
    .optional(),
});

const getArtifactSchema = z.object({
  artifactId: z.string().trim().min(1),
});

const synthesizeArtifactSchema = z.object({
  codexId: z.string().trim().min(1),
  artifactType: z.enum([
    'audio_overview',
    'slide_deck',
    'mind_map',
    'report',
    'flashcards',
    'quiz',
    'data_table',
  ]),
  title: z.string().trim().optional(),
  duration: z.enum(['short', 'default', 'detailed']).optional(),
  language: z.string().trim().optional(),
  style: z.string().trim().optional(),
  focusPrompt: z.string().optional(),
  requireLlm: z.boolean().optional(),
});

function isPrivateHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.localhost')
  ) {
    return true;
  }
  const parts = lower.split('.').map((p) => Number(p));
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function inferMimeTypeFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'text/typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx')) return 'text/javascript';
  return 'text/plain';
}

function formatDurationLabel(seconds: number | undefined): string | undefined {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return undefined;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class GatewayCodexControlHandler {
  private readonly storageDir: string;
  private readonly casStore: ICasFileStore;
  private readonly db: ISqliteCodexDb;
  private readonly facade: CodexFacade;
  private readonly auxDb: BetterSqlite3.Database;
  private readonly ownsAuxDb: boolean;
  private readonly ownsFacade: boolean;
  private readonly llmRunnerOverride?: CodexLlmRunner;
  private readonly webSearchOverride?: CodexWebSearchRunner;
  private readonly listModelsOverride?: () => Promise<readonly CodexModelOption[]>;
  private readonly allowPrivateUrls: boolean;
  private readonly requireLlmForArtifacts: boolean;
  private readonly sendEvent?: (type: string, payload: unknown) => void;

  public constructor(deps: GatewayCodexControlDeps = {}) {
    const cfgObj = config as Record<string, unknown>;
    const defaultHome =
      (typeof cfgObj.zavorthHome === 'string' && cfgObj.zavorthHome) ||
      path.join(os.homedir(), '.zavorth');
    this.storageDir =
      deps.storageDir ||
      (deps.dbPath === ':memory:' ? ':memory:' : path.join(defaultHome, 'codex'));

    const resolvedDbPath =
      deps.dbPath ||
      (this.storageDir === ':memory:' ? ':memory:' : path.join(this.storageDir, 'vault.db'));

    this.casStore =
      deps.casStore ||
      new CasFileStore(
        this.storageDir === ':memory:' ? path.join(os.tmpdir(), `zavorth-codex-cas-${process.pid}`) : this.storageDir,
      );
    this.db = deps.db || new SqliteCodexDb(resolvedDbPath);
    if (deps.facade) {
      this.facade = deps.facade;
      this.ownsFacade = false;
    } else {
      this.facade = new CodexFacade({
        storageDir: this.storageDir === ':memory:' ? path.join(os.tmpdir(), `zavorth-codex-cas-${process.pid}`) : this.storageDir,
        dbPath: resolvedDbPath,
        casStore: this.casStore,
        db: this.db,
        audioEngine: deps.audioEngine,
      });
      this.ownsFacade = true;
    }

    const auxPath =
      resolvedDbPath === ':memory:'
        ? ':memory:'
        : path.join(path.dirname(path.resolve(resolvedDbPath)), 'codex-ui-state.sqlite');
    if (auxPath !== ':memory:') {
      fs.mkdirSync(path.dirname(auxPath), { recursive: true });
    }
    this.auxDb = new BetterSqlite3(auxPath);
    this.ownsAuxDb = true;
    this.initializeAuxSchema();

    this.llmRunnerOverride = deps.llmRunner;
    this.webSearchOverride = deps.webSearch;
    this.listModelsOverride = deps.listModels;
    this.allowPrivateUrls = deps.allowPrivateUrls ?? false;
    this.requireLlmForArtifacts = deps.requireLlmForArtifacts ?? false;
    this.sendEvent = deps.sendEvent;
  }

  private initializeAuxSchema(): void {
    this.auxDb.exec(`
      CREATE TABLE IF NOT EXISTS codex_workspace_prefs (
        codex_id TEXT PRIMARY KEY,
        prefs_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS codex_messages (
        id TEXT PRIMARY KEY,
        codex_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        citations_json TEXT NOT NULL DEFAULT '[]',
        scope_mode TEXT,
        model_name TEXT,
        reasoning_effort TEXT,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS codex_source_summaries (
        source_id TEXT PRIMARY KEY,
        codex_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_codex_messages_codex ON codex_messages(codex_id, timestamp);
    `);
  }

  public canHandle(method: string): boolean {
    return method.startsWith('codex.');
  }

  public close(): void {
    if (this.ownsAuxDb) {
      this.auxDb.close();
    }
    if (this.ownsFacade) {
      this.facade.close();
    }
  }

  public async handle(method: string, params: Record<string, unknown>): Promise<HandlerOutcome> {
    try {
      switch (method) {
        case 'codex.list':
          return { ok: true, result: this.handleListCodices() };
        case 'codex.create':
          return this.handleCreateCodex(params);
        case 'codex.get':
          return this.handleGetCodex(params);
        case 'codex.update':
          return this.handleUpdateCodex(params);
        case 'codex.delete':
          return this.handleDeleteCodex(params);
        case 'codex.models.list':
          return { ok: true, result: { models: await this.handleListModels() } };
        case 'codex.sources.list':
          return this.handleListSources(params);
        case 'codex.sources.get':
          return this.handleGetSource(params);
        case 'codex.sources.add':
          return await this.handleAddSource(params);
        case 'codex.sources.toggle':
          return this.handleToggleSource(params);
        case 'codex.sources.delete':
          return this.handleDeleteSource(params);
        case 'codex.query':
          return await this.handleQueryCodex(params);
        case 'codex.artifacts.list':
          return this.handleListArtifacts(params);
        case 'codex.artifacts.get':
          return this.handleGetArtifact(params);
        case 'codex.artifacts.synthesize':
          return await this.handleSynthesizeArtifact(params);
        default:
          return {
            ok: false,
            code: 'unknown_method',
            message: `Unsupported codex method: ${method}`,
          };
      }
    } catch (error: unknown) {
      return {
        ok: false,
        code: 'codex_error',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private readWorkspacePrefs(codexId: string): WorkspacePrefsRecord {
    const row = this.auxDb
      .prepare('SELECT prefs_json FROM codex_workspace_prefs WHERE codex_id = ?')
      .get(codexId) as { prefs_json: string } | undefined;
    if (!row) return {};
    try {
      return JSON.parse(row.prefs_json) as WorkspacePrefsRecord;
    } catch {
      return {};
    }
  }

  private writeWorkspacePrefs(codexId: string, prefs: WorkspacePrefsRecord): void {
    const current = this.readWorkspacePrefs(codexId);
    const merged: WorkspacePrefsRecord = { ...current, ...prefs };
    this.auxDb
      .prepare(
        `INSERT INTO codex_workspace_prefs (codex_id, prefs_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(codex_id) DO UPDATE SET prefs_json = excluded.prefs_json, updated_at = excluded.updated_at`,
      )
      .run(codexId, JSON.stringify(merged), new Date().toISOString());
  }

  private readSourceSummary(sourceId: string): string | null {
    const row = this.auxDb
      .prepare('SELECT summary FROM codex_source_summaries WHERE source_id = ?')
      .get(sourceId) as { summary: string } | undefined;
    return row ? row.summary : null;
  }

  private writeSourceSummary(sourceId: string, codexId: string, summary: string): void {
    this.auxDb
      .prepare(
        `INSERT INTO codex_source_summaries (source_id, codex_id, summary, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(source_id) DO UPDATE SET summary = excluded.summary, updated_at = excluded.updated_at`,
      )
      .run(sourceId, codexId, summary, new Date().toISOString());
  }

  private listMessages(codexId: string): CodexMessageView[] {
    const rows = this.auxDb
      .prepare(
        `SELECT id, codex_id, role, content, citations_json, scope_mode, model_name, reasoning_effort, timestamp
         FROM codex_messages
         WHERE codex_id = ?
         ORDER BY timestamp ASC`,
      )
      .all(codexId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      codexId: String(r.codex_id),
      role: r.role === 'user' ? 'user' : 'assistant',
      content: String(r.content),
      citations: (() => {
        try {
          const parsed = JSON.parse(String(r.citations_json || '[]'));
          return Array.isArray(parsed) ? (parsed as CodexCitationView[]) : [];
        } catch {
          return [];
        }
      })(),
      scopeMode: r.scope_mode ? (String(r.scope_mode) as CodexScopeMode) : undefined,
      modelName: r.model_name ? String(r.model_name) : null,
      reasoningEffort: r.reasoning_effort ? String(r.reasoning_effort) : null,
      timestamp: String(r.timestamp),
    }));
  }

  private insertMessage(msg: CodexMessageView): void {
    this.auxDb
      .prepare(
        `INSERT INTO codex_messages (id, codex_id, role, content, citations_json, scope_mode, model_name, reasoning_effort, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        msg.id,
        msg.codexId,
        msg.role,
        msg.content,
        JSON.stringify(msg.citations),
        msg.scopeMode ?? null,
        msg.modelName ?? null,
        msg.reasoningEffort ?? null,
        msg.timestamp,
      );
  }

  private mapWorkspace(ws: ReturnType<CodexFacade['getCodex']>): CodexWorkspaceView | null {
    if (!ws) return null;
    const prefs = this.readWorkspacePrefs(ws.id);
    const meta = (ws.metadata ?? {}) as Record<string, unknown>;
    const sources = this.facade.listSources(ws.id);
    const artifacts = this.facade.listArtifacts(ws.id);

    const toneRaw = prefs.tone ?? (typeof meta.tone === 'string' ? meta.tone : 'executive');
    const langRaw = prefs.language ?? (typeof meta.language === 'string' ? meta.language : 'en');

    return {
      id: ws.id,
      title: prefs.title ?? ws.title,
      description: prefs.description ?? ws.description,
      scopeMode: ws.scopeMode,
      tags: prefs.tags ?? ws.tags,
      sourceIds: ws.sourceIds,
      sourceCount: sources.length,
      artifactCount: artifacts.length,
      tone:
        toneRaw === 'concise' || toneRaw === 'detailed' || toneRaw === 'executive'
          ? toneRaw
          : 'executive',
      language:
        langRaw === 'pt' || langRaw === 'en' || langRaw === 'es' || langRaw === 'fr'
          ? langRaw
          : 'en',
      customInstructions:
        prefs.customInstructions ??
        (typeof meta.customInstructions === 'string' ? meta.customInstructions : ''),
      createdAt: ws.createdAt,
      updatedAt: ws.updatedAt,
    };
  }

  private mapSource(source: SourceDocument, includeFullContent = true): CodexSourceView {
    const chunks = this.db.getChunksForSource(source.id);
    const totalTokens = chunks.reduce((acc, c) => acc + (c.tokenCount || 0), 0);

    let fullContent = '';
    if (includeFullContent) {
      if (chunks.length > 0 && (source.mimeType.startsWith('audio/') || source.mimeType.startsWith('video/'))) {
        fullContent = chunks.map((c) => c.content).join('\n');
      } else if (this.casStore.has(source.sha256)) {
        try {
          if (
            source.mimeType.startsWith('text/') ||
            source.mimeType.includes('json') ||
            source.mimeType.includes('markdown') ||
            source.mimeType.includes('xml')
          ) {
            fullContent = this.casStore.readString(source.sha256);
          } else {
            fullContent = chunks.map((c) => c.content).join('\n\n');
          }
        } catch {
          fullContent = chunks.map((c) => c.content).join('\n\n');
        }
      } else {
        fullContent = chunks.map((c) => c.content).join('\n\n');
      }
    }

    const contentPreview =
      chunks[0]?.content.slice(0, 200).trim() ||
      fullContent.slice(0, 200).trim() ||
      source.title;

    const metaSummary =
      typeof source.metadata?.aiSummary === 'string' ? source.metadata.aiSummary : null;
    const storedSummary = this.readSourceSummary(source.id);
    const aiSummary =
      storedSummary ||
      metaSummary ||
      `Indexed ${source.chunkCount} chunks (${source.wordCount} words, SHA-256 ${source.sha256.slice(0, 12)}): ${contentPreview}`;

    return {
      id: source.id,
      codexId: source.codexId,
      title: source.title,
      originalFilename: source.originalFilename,
      mimeType: source.mimeType,
      byteSize: source.byteSize,
      sha256: source.sha256,
      casStoragePath: source.casStoragePath,
      status: source.status,
      chunkCount: source.chunkCount,
      wordCount: source.wordCount,
      totalTokens: totalTokens > 0 ? totalTokens : Math.max(1, Math.round(source.wordCount * 1.3)),
      isActive: source.active,
      contentPreview,
      aiSummary,
      fullContent,
      createdAt: source.createdAt,
      updatedAt: source.updatedAt,
    };
  }

  private mapArtifact(artifact: StudioArtifact): CodexArtifactView {
    const meta = (artifact.metadata ?? {}) as Record<string, unknown>;
    let durationLabel: string | undefined;
    if (typeof meta.totalDurationSeconds === 'number') {
      durationLabel = formatDurationLabel(meta.totalDurationSeconds);
    } else if (artifact.artifactType === 'audio_overview') {
      try {
        const parsed = JSON.parse(artifact.content) as { totalDurationSeconds?: number };
        durationLabel = formatDurationLabel(parsed.totalDurationSeconds);
      } catch (error) { logger.debug('Non-JSON audio content; leave undefined', error); }
    }

    return {
      id: artifact.id,
      codexId: artifact.codexId,
      artifactType: artifact.artifactType,
      title: artifact.title,
      format: artifact.format,
      content: artifact.content,
      sourceEvidenceIds: artifact.sourceEvidenceIds,
      ...(durationLabel ? { durationLabel } : {}),
      metadata: artifact.metadata,
      createdAt: artifact.createdAt,
    };
  }

  private handleListCodices(): { codices: CodexWorkspaceView[] } {
    const list = this.facade
      .listCodices()
      .map((ws) => this.mapWorkspace(ws))
      .filter((ws): ws is CodexWorkspaceView => ws !== null);
    return { codices: list };
  }

  private handleCreateCodex(params: Record<string, unknown>): HandlerOutcome {
    const parsed = createCodexSchema.safeParse(params);
    if (!parsed.success) {
      return {
        ok: false,
        code: 'invalid_params',
        message: parsed.error.issues[0]?.message || 'Invalid codex.create parameters.',
      };
    }

    const created = this.facade.createCodex({
      title: parsed.data.title,
      description: parsed.data.description,
      scopeMode: parsed.data.scopeMode ?? 'strict_sources',
      tags: parsed.data.tags ?? [],
      metadata: {
        tone: parsed.data.tone ?? 'executive',
        language: parsed.data.language ?? 'en',
        customInstructions: parsed.data.customInstructions ?? '',
      },
    });

    this.writeWorkspacePrefs(created.id, {
      title: created.title,
      description: created.description,
      tags: created.tags,
      tone: parsed.data.tone ?? 'executive',
      language: parsed.data.language ?? 'en',
      customInstructions: parsed.data.customInstructions ?? '',
    });

    const codex = this.mapWorkspace(created)!;
    this.sendEvent?.('codex.updated', { action: 'created', codexId: codex.id });
    return { ok: true, result: { codex } };
  }

  private handleGetCodex(params: Record<string, unknown>): HandlerOutcome {
    const parsed = getCodexSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'codexId is required.' };
    }

    const raw = this.facade.getCodex(parsed.data.codexId);
    const codex = this.mapWorkspace(raw);
    if (!codex) {
      return {
        ok: false,
        code: 'codex_not_found',
        message: `Codex not found: ${parsed.data.codexId}`,
      };
    }

    const sources = this.facade.listSources(codex.id).map((s) => this.mapSource(s, true));
    const artifacts = this.facade.listArtifacts(codex.id).map((a) => this.mapArtifact(a));
    const messages = this.listMessages(codex.id);
    return { ok: true, result: { codex, sources, artifacts, messages } };
  }

  private handleUpdateCodex(params: Record<string, unknown>): HandlerOutcome {
    const parsed = updateCodexSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'Invalid codex.update parameters.' };
    }

    const existing = this.facade.getCodex(parsed.data.codexId);
    if (!existing) {
      return {
        ok: false,
        code: 'codex_not_found',
        message: `Codex not found: ${parsed.data.codexId}`,
      };
    }

    if (parsed.data.scopeMode) {
      this.facade.setScopeMode(parsed.data.codexId, parsed.data.scopeMode);
    }

    this.writeWorkspacePrefs(parsed.data.codexId, {
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(parsed.data.tags !== undefined ? { tags: parsed.data.tags } : {}),
      ...(parsed.data.tone !== undefined ? { tone: parsed.data.tone } : {}),
      ...(parsed.data.language !== undefined ? { language: parsed.data.language } : {}),
      ...(parsed.data.customInstructions !== undefined
        ? { customInstructions: parsed.data.customInstructions }
        : {}),
    });

    const codex = this.mapWorkspace(this.facade.getCodex(parsed.data.codexId))!;
    this.sendEvent?.('codex.updated', { action: 'updated', codexId: codex.id });
    return { ok: true, result: { codex } };
  }

  private handleDeleteCodex(params: Record<string, unknown>): HandlerOutcome {
    const parsed = deleteCodexSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'codexId is required.' };
    }

    const deleted = this.facade.deleteCodex(parsed.data.codexId);
    if (!deleted) {
      return {
        ok: false,
        code: 'codex_not_found',
        message: `Codex not found: ${parsed.data.codexId}`,
      };
    }

    this.auxDb.prepare('DELETE FROM codex_workspace_prefs WHERE codex_id = ?').run(parsed.data.codexId);
    this.auxDb.prepare('DELETE FROM codex_messages WHERE codex_id = ?').run(parsed.data.codexId);
    this.auxDb.prepare('DELETE FROM codex_source_summaries WHERE codex_id = ?').run(parsed.data.codexId);

    this.sendEvent?.('codex.updated', { action: 'deleted', codexId: parsed.data.codexId });
    return { ok: true, result: { ok: true, deleted: true, codexId: parsed.data.codexId } };
  }

  private async handleListModels(): Promise<readonly CodexModelOption[]> {
    if (this.listModelsOverride) {
      return this.listModelsOverride();
    }

    const options: CodexModelOption[] = [];
    const seen = new Set<string>();

    try {
      const configured = await ProviderConfigService.getInstance().getProviders();
      for (const provider of configured) {
        if (!provider.enabled) continue;
        const modelId = provider.defaultModel?.trim();
        if (!modelId || seen.has(`${provider.providerId}:${modelId}`)) continue;
        seen.add(`${provider.providerId}:${modelId}`);
        options.push({
          id: modelId,
          label: modelId,
          providerId: provider.providerId,
          providerLabel: provider.displayName,
        });
      }
    } catch (error) { logger.debug('Database may not be initialized in standalone control socket sessions; fall through to catalog.', error); }

    try {
      const catalogProviders = DynamicModelCatalogService.getAllProviders();
      for (const provider of catalogProviders) {
        if (!provider.models) continue;
        const entries = Object.values(provider.models);
        for (const model of entries.slice(0, 3)) {
          const key = `${provider.id}:${model.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          options.push({
            id: model.id,
            label: model.name || model.id,
            providerId: provider.id,
            providerLabel: provider.name,
          });
          if (options.length >= 24) break;
        }
        if (options.length >= 24) break;
      }
    } catch (error) { logger.debug('Catalog unavailable in isolated runtime', error); }

    return options;
  }

  private handleListSources(params: Record<string, unknown>): HandlerOutcome {
    const parsed = listSourcesSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'codexId is required.' };
    }
    const sources = this.facade
      .listSources(parsed.data.codexId, parsed.data.activeOnly ?? false)
      .map((s) => this.mapSource(s, true));
    return { ok: true, result: { sources } };
  }

  private handleGetSource(params: Record<string, unknown>): HandlerOutcome {
    const parsed = getSourceSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'sourceId is required.' };
    }
    const source = this.facade.getSource(parsed.data.sourceId);
    if (!source) {
      return {
        ok: false,
        code: 'source_not_found',
        message: `Source not found: ${parsed.data.sourceId}`,
      };
    }
    return { ok: true, result: { source: this.mapSource(source, true) } };
  }

  private async handleAddSource(params: Record<string, unknown>): Promise<HandlerOutcome> {
    const parsed = addSourceSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'Invalid codex.sources.add parameters.' };
    }

    const data = parsed.data;
    const codex = this.facade.getCodex(data.codexId);
    if (!codex) {
      return {
        ok: false,
        code: 'codex_not_found',
        message: `Codex not found: ${data.codexId}`,
      };
    }

    let source: SourceDocument;

    if (data.filePath) {
      const resolvedPath = path.resolve(data.filePath);
      if (!fs.existsSync(resolvedPath)) {
        return {
          ok: false,
          code: 'source_file_not_found',
          message: `Source file does not exist: ${resolvedPath}`,
        };
      }
      const stat = fs.statSync(resolvedPath);
      if (!stat.isFile()) {
        return {
          ok: false,
          code: 'invalid_source_file',
          message: `Source path is not a regular file: ${resolvedPath}`,
        };
      }
      const fileBuffer = fs.readFileSync(resolvedPath);
      const basename = path.basename(resolvedPath);
      const resolvedTitle = data.title || basename;
      const mimeType = data.mimeType || inferMimeTypeFromFilename(basename);
      source = await this.facade.ingestDocument({
        codexId: data.codexId,
        title: resolvedTitle,
        content: fileBuffer,
        originalFilename: data.originalFilename || basename,
        mimeType,
        metadata: { ingestedFromPath: resolvedPath },
      });
    } else if (data.url) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(data.url);
      } catch {
        return {
          ok: false,
          code: 'invalid_url',
          message: `Invalid source URL: ${data.url}`,
        };
      }
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return {
          ok: false,
          code: 'invalid_url',
          message: 'Only http:// and https:// URLs are supported.',
        };
      }
      if (!this.allowPrivateUrls && isPrivateHostname(parsedUrl.hostname)) {
        return {
          ok: false,
          code: 'ssrf_blocked',
          message: `Private or loopback URL blocked by security policy: ${parsedUrl.hostname}`,
        };
      }
      source = await this.facade.ingestUrl({
        codexId: data.codexId,
        title: data.title || data.url,
        url: parsedUrl.toString(),
      });
    } else if (data.contentBase64) {
      const buffer = Buffer.from(data.contentBase64, 'base64');
      const filename = data.originalFilename || data.title || 'source.bin';
      source = await this.facade.ingestDocument({
        codexId: data.codexId,
        title: data.title || filename,
        content: buffer,
        originalFilename: filename,
        mimeType: data.mimeType || inferMimeTypeFromFilename(filename),
      });
    } else if (data.content && data.content.trim().length > 0) {
      const title = data.title || 'Untitled Note';
      const filename = data.originalFilename || title;
      source = await this.facade.ingestDocument({
        codexId: data.codexId,
        title,
        content: data.content,
        originalFilename: filename,
        mimeType: data.mimeType || inferMimeTypeFromFilename(filename),
      });
    } else {
      return {
        ok: false,
        code: 'empty_source',
        message: 'Provide filePath, url, contentBase64, or non-empty text content.',
      };
    }

    const mapped = this.mapSource(source, true);
    const generatedSummary = await this.tryGenerateSourceSummary(mapped);
    if (generatedSummary) {
      this.writeSourceSummary(mapped.id, mapped.codexId, generatedSummary);
    }

    const finalSource = this.mapSource(this.facade.getSource(source.id) ?? source, true);
    this.sendEvent?.('codex.updated', {
      action: 'source_added',
      codexId: data.codexId,
      sourceId: finalSource.id,
    });
    return { ok: true, result: { source: finalSource } };
  }

  private async tryGenerateSourceSummary(source: CodexSourceView): Promise<string | null> {
    const excerpt = source.fullContent.slice(0, 4000).trim();
    if (!excerpt) return null;

    if (this.llmRunnerOverride) {
      try {
        const res = await this.llmRunnerOverride(
          'Summarize the provided document in 2 concise, factual sentences based strictly on the text.',
          `Title: ${source.title}\n\n${excerpt}`,
        );
        if (res.trim()) return res.trim();
      } catch (error) { logger.debug('Fall through to deterministic structural summary', error); }
    }

    const firstParagraph = excerpt
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .find((p) => p.length > 0);
    const preview = (firstParagraph || excerpt).slice(0, 220);
    return `${preview}${preview.length >= 220 ? '...' : ''} (${source.chunkCount} chunks, ${source.wordCount} words, SHA-256 ${source.sha256.slice(0, 12)})`;
  }

  private handleToggleSource(params: Record<string, unknown>): HandlerOutcome {
    const parsed = toggleSourceSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'sourceId is required.' };
    }

    const current = this.facade.getSource(parsed.data.sourceId);
    if (!current) {
      return {
        ok: false,
        code: 'source_not_found',
        message: `Source not found: ${parsed.data.sourceId}`,
      };
    }

    const nextActive = parsed.data.active !== undefined ? parsed.data.active : !current.active;
    const ok = this.facade.toggleSourceActive(parsed.data.sourceId, nextActive);
    this.sendEvent?.('codex.updated', {
      action: 'source_toggled',
      codexId: current.codexId,
      sourceId: current.id,
      active: nextActive,
    });
    return { ok: true, result: { ok, sourceId: current.id, codexId: current.codexId, active: nextActive } };
  }

  private handleDeleteSource(params: Record<string, unknown>): HandlerOutcome {
    const parsed = deleteSourceSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'sourceId is required.' };
    }

    const existing = this.facade.getSource(parsed.data.sourceId);
    if (!existing) {
      return {
        ok: false,
        code: 'source_not_found',
        message: `Source not found: ${parsed.data.sourceId}`,
      };
    }

    const deleted = this.facade.deleteSource(parsed.data.sourceId);
    this.auxDb.prepare('DELETE FROM codex_source_summaries WHERE source_id = ?').run(parsed.data.sourceId);
    this.sendEvent?.('codex.updated', {
      action: 'source_deleted',
      codexId: existing.codexId,
      sourceId: existing.id,
    });
    return { ok: true, result: { ok: deleted, sourceId: existing.id, codexId: existing.codexId } };
  }

  private async resolveConfiguredProviderId(): Promise<string | undefined> {
    try {
      const configured = await ProviderConfigService.getInstance().getProviders();
      const firstValidDbProvider = configured.find(
        (provider) =>
          provider.enabled
          && UNIVERSAL_PROVIDER_CATALOG.some(
            (entry) => entry.runtimeSupported && entry.id === provider.providerId,
          ),
      );
      if (firstValidDbProvider?.providerId) {
        return firstValidDbProvider.providerId;
      }
    } catch (error) { logger.debug('Provider DB unavailable in isolated workspace; fall back to catalog env discovery.', error); }

    const catalogMatch = UNIVERSAL_PROVIDER_CATALOG.find(
      (entry) =>
        entry.runtimeSupported
        && entry.category !== 'local'
        && ((entry.envKey && Boolean(process.env[entry.envKey]?.trim()))
          || (entry.envKeys ?? []).some((key) => Boolean(process.env[key]?.trim()))),
    );
    return catalogMatch?.id;
  }

  private async runLlm(
    systemPrompt: string,
    userPrompt: string,
    options?: { readonly modelName?: string; readonly reasoningEffort?: string },
  ): Promise<string> {
    if (this.llmRunnerOverride) {
      return this.llmRunnerOverride(systemPrompt, userPrompt, options);
    }

    const invokeWithRuntime = async (preferredProvider?: string) => {
      const runtime = new ZavorthLlmRuntimeService(preferredProvider);
      return runtime.synthesize(systemPrompt, userPrompt, {
        ...(options?.modelName ? { modelName: options.modelName } : {}),
        allowFallback: options?.modelName ? false : true,
        timeoutMs: 45_000,
      });
    };

    const runAttempt = async () => {
      try {
        return await invokeWithRuntime();
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (!/No provider selected/i.test(message)) {
          throw err;
        }
        const resolvedProvider = await this.resolveConfiguredProviderId();
        if (!resolvedProvider) {
          throw err;
        }
        return await invokeWithRuntime(resolvedProvider);
      }
    };

    let response;
    try {
      response = await runAttempt();
    } catch (firstError: unknown) {
      const msg = firstError instanceof Error ? firstError.message : String(firstError);
      const isTransient = /\b(429|503|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand)\b/i.test(msg);
      if (!isTransient) {
        throw firstError;
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
      response = await runAttempt();
    }
    if (!response.content || !response.content.trim()) {
      throw new Error('LLM provider returned an empty response.');
    }
    return response.content.trim();
  }

  private async runWebSearch(query: string, limit = 5): Promise<readonly CodexWebSearchHit[]> {
    if (this.webSearchOverride) {
      return this.webSearchOverride(query, limit);
    }
    const service = new SearchQueryService();
    const result = await service.search({
      query,
      mode: 'deep',
      limit,
      extractPages: true,
    });
    if (!result.ok) {
      throw new Error(result.error?.message || 'Web search failed.');
    }
    return result.items.map((item) => ({
      title: item.title,
      url: item.url,
      snippet: item.extractedContent?.excerpt || item.snippet,
    }));
  }

  private async handleQueryCodex(params: Record<string, unknown>): Promise<HandlerOutcome> {
    const parsed = queryCodexSchema.safeParse(params);
    if (!parsed.success) {
      return {
        ok: false,
        code: 'invalid_params',
        message: 'codexId and non-empty query are required.',
      };
    }

    const { codexId, query, modelName, reasoningEffort, limit } = parsed.data;
    const codex = this.mapWorkspace(this.facade.getCodex(codexId));
    if (!codex) {
      return { ok: false, code: 'codex_not_found', message: `Codex not found: ${codexId}` };
    }

    const activeSources = this.facade.listSources(codexId, true);
    if (activeSources.length === 0 && codex.scopeMode === 'strict_sources') {
      return {
        ok: false,
        code: 'no_active_sources',
        message: 'No active sources are enabled in this Codex for strict grounded synthesis.',
      };
    }

    const lexicalMatches: readonly LexicalSearchResult[] =
      activeSources.length > 0 ? this.facade.search(codexId, query, limit ?? 8, true) : [];

    const contextChunks: Array<{
      readonly sourceId: string;
      readonly sourceTitle: string;
      readonly chunkId: string;
      readonly startLine: number;
      readonly endLine: number;
      readonly section: string;
      readonly content: string;
    }> = [];
    const seenChunkIds = new Set<string>();

    for (const match of lexicalMatches) {
      if (seenChunkIds.has(match.chunk.id)) continue;
      seenChunkIds.add(match.chunk.id);
      contextChunks.push({
        sourceId: match.source.id,
        sourceTitle: match.source.title,
        chunkId: match.chunk.id,
        startLine: match.chunk.startLine,
        endLine: match.chunk.endLine,
        section: match.chunk.parentSectionTitle,
        content: match.chunk.content,
      });
    }

    if (contextChunks.length < 4 && activeSources.length > 0) {
      for (const src of activeSources) {
        for (const chunk of this.db.getChunksForSource(src.id).slice(0, 2)) {
          if (seenChunkIds.has(chunk.id)) continue;
          seenChunkIds.add(chunk.id);
          contextChunks.push({
            sourceId: src.id,
            sourceTitle: src.title,
            chunkId: chunk.id,
            startLine: chunk.startLine,
            endLine: chunk.endLine,
            section: chunk.parentSectionTitle,
            content: chunk.content,
          });
          if (contextChunks.length >= 8) break;
        }
        if (contextChunks.length >= 8) break;
      }
    }

    let webResults: readonly CodexWebSearchHit[] = [];
    let webFailureNote = '';
    if (codex.scopeMode === 'sources_and_agent_web') {
      try {
        webResults = await this.runWebSearch(query, 5);
      } catch (error: unknown) {
        webFailureNote = error instanceof Error ? error.message : String(error);
        if (activeSources.length === 0) {
          return {
            ok: false,
            code: 'web_search_unavailable',
            message: `Web search unavailable and no active local sources selected: ${webFailureNote}`,
          };
        }
      }
    }

    const numberedSourcesBlock = contextChunks
      .map(
        (c, idx) =>
          `[${idx + 1}] Source: ${c.sourceTitle} (Lines L${c.startLine}-L${c.endLine}, Section: ${c.section})\n${c.content}`,
      )
      .join('\n\n');

    const webBlock =
      webResults.length > 0
        ? `\n\nWeb Search Evidence:\n${webResults
            .map((w, idx) => `[W${idx + 1}] ${w.title} (${w.url})\n${w.snippet}`)
            .join('\n\n')}`
        : '';

    const systemPrompt = [
      'You are MNEMOS Codex, a strictly grounded research and engineering assistant.',
      codex.scopeMode === 'strict_sources'
        ? 'Answer strictly from the provided active source excerpts. Never invent facts beyond the evidence. If evidence is missing, say so explicitly.'
        : 'Answer using the provided active source excerpts and, where needed, the provided web search evidence. Cite sources explicitly.',
      `Preferred tone: ${codex.tone}. Preferred language: ${codex.language}.`,
      codex.customInstructions ? `Workspace instructions: ${codex.customInstructions}` : '',
      reasoningEffort ? `Reasoning effort: ${reasoningEffort}.` : '',
      'Include clear claims grounded in the provided passages so citations can be audited.',
    ]
      .filter(Boolean)
      .join('\n');

    const userPrompt = `Codex: ${codex.title}\nQuestion: ${query}\n\nActive Source Excerpts:\n${numberedSourcesBlock || '(none)'}${webBlock}`;

    let rawAnswer: string;
    try {
      rawAnswer = await this.runLlm(systemPrompt, userPrompt, { modelName, reasoningEffort });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        code: 'llm_unavailable',
        message: `Backend LLM synthesis unavailable: ${reason}`,
      };
    }

    const activeSourceIds = activeSources.map((s) => s.id);
    const audit =
      activeSourceIds.length > 0
        ? await this.facade.verifyClaims(codexId, rawAnswer, activeSourceIds)
        : null;

    const citations: CodexCitationView[] = [];
    const seenCitationKeys = new Set<string>();

    if (audit) {
      for (const report of audit.reports) {
        if (!report.evidence) continue;
        const src = activeSources.find((s) => s.id === report.evidence?.sourceId);
        const key = `${report.evidence.sourceId}:${report.evidence.chunkId}`;
        if (seenCitationKeys.has(key)) continue;
        seenCitationKeys.add(key);
        const index = citations.length + 1;
        const lines = `L${report.evidence.startLine}-L${report.evidence.endLine}`;
        citations.push({
          index,
          pill: report.citationPill || `[${index}#${lines}]`,
          sourceId: report.evidence.sourceId,
          sourceTitle: src?.title || report.evidence.sourceId,
          chunkId: report.evidence.chunkId,
          lines,
          quote: report.evidence.directQuote,
          classification: report.classification,
          entailmentScore: report.entailmentScore,
        });
      }
    }

    if (citations.length === 0 && contextChunks.length > 0) {
      for (const chunk of contextChunks.slice(0, 3)) {
        const key = `${chunk.sourceId}:${chunk.chunkId}`;
        if (seenCitationKeys.has(key)) continue;
        seenCitationKeys.add(key);
        const index = citations.length + 1;
        const lines = `L${chunk.startLine}-L${chunk.endLine}`;
        citations.push({
          index,
          pill: `[${index}#${lines}]`,
          sourceId: chunk.sourceId,
          sourceTitle: chunk.sourceTitle,
          chunkId: chunk.chunkId,
          lines,
          quote: chunk.content.slice(0, 200),
          classification: 'insufficient_evidence',
        });
      }
    }

    for (const hit of webResults.slice(0, 3)) {
      const index = citations.length + 1;
      citations.push({
        index,
        pill: `[W${index}]`,
        sourceId: hit.url,
        sourceTitle: hit.title || hit.url,
        quote: hit.snippet.slice(0, 200),
        classification: 'web',
        url: hit.url,
      });
    }

    const now = Date.now();
    const userMessage: CodexMessageView = {
      id: `msg_user_${now}_${crypto.randomBytes(3).toString('hex')}`,
      codexId,
      role: 'user',
      content: query,
      citations: [],
      scopeMode: codex.scopeMode,
      timestamp: new Date(now).toISOString(),
    };

    const assistantMessage: CodexMessageView = {
      id: `msg_assistant_${now + 1}_${crypto.randomBytes(3).toString('hex')}`,
      codexId,
      role: 'assistant',
      content: rawAnswer,
      citations,
      scopeMode: codex.scopeMode,
      modelName: modelName ?? null,
      reasoningEffort: reasoningEffort ?? null,
      timestamp: new Date(now + 1).toISOString(),
    };

    this.insertMessage(userMessage);
    this.insertMessage(assistantMessage);
    this.sendEvent?.('codex.updated', {
      action: 'queried',
      codexId,
      messageId: assistantMessage.id,
    });

    return {
      ok: true,
      result: {
        userMessage,
        assistantMessage,
        audit,
        webResults,
        ...(webFailureNote ? { webWarning: webFailureNote } : {}),
      },
    };
  }

  private handleListArtifacts(params: Record<string, unknown>): HandlerOutcome {
    const parsed = listArtifactsSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'codexId is required.' };
    }
    const artifacts = this.facade
      .listArtifacts(parsed.data.codexId, parsed.data.type)
      .map((a) => this.mapArtifact(a));
    return { ok: true, result: { artifacts } };
  }

  private handleGetArtifact(params: Record<string, unknown>): HandlerOutcome {
    const parsed = getArtifactSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'artifactId is required.' };
    }
    const artifact = this.facade.getArtifact(parsed.data.artifactId);
    if (!artifact) {
      return {
        ok: false,
        code: 'artifact_not_found',
        message: `Artifact not found: ${parsed.data.artifactId}`,
      };
    }

    let audioBase64: string | undefined;
    let audioMimeType: string | undefined;
    const audioStoragePath =
      typeof artifact.metadata?.audioPath === 'string' ? artifact.metadata.audioPath : undefined;
    if (audioStoragePath) {
      const hash = path.basename(audioStoragePath);
      if (hash && this.casStore.has(hash)) {
        try {
          const buf = this.casStore.readBuffer(hash);
          const detectedMime = detectAudioContainerMime(buf);
          const metaMime =
            artifact.metadata?.audioMimeType === 'audio/wav' ||
            artifact.metadata?.audioMimeType === 'audio/mpeg'
              ? artifact.metadata.audioMimeType
              : null;
          const resolvedMime = detectedMime ?? metaMime;
          if (resolvedMime) {
            audioBase64 = buf.toString('base64');
            audioMimeType = resolvedMime;
          }
        } catch (error) { logger.debug('Leave audio bytes absent if unreadable', error); }
      }
    }

    return {
      ok: true,
      result: {
        artifact: this.mapArtifact(artifact),
        ...(audioBase64 ? { audioBase64, audioMimeType } : {}),
      },
    };
  }

  private async handleSynthesizeArtifact(params: Record<string, unknown>): Promise<HandlerOutcome> {
    const parsed = synthesizeArtifactSchema.safeParse(params);
    if (!parsed.success) {
      return {
        ok: false,
        code: 'invalid_params',
        message: 'Invalid codex.artifacts.synthesize parameters.',
      };
    }

    const { codexId, artifactType, title, duration, language, style, focusPrompt, requireLlm } =
      parsed.data;

    const codex = this.facade.getCodex(codexId);
    if (!codex) {
      return { ok: false, code: 'codex_not_found', message: `Codex not found: ${codexId}` };
    }

    const activeSources = this.facade.listSources(codexId, true);
    if (activeSources.length === 0) {
      return {
        ok: false,
        code: 'no_active_sources',
        message: 'At least one active source is required to synthesize an artifact.',
      };
    }

    const directiveParts = [
      duration ? `Length/depth: ${duration}.` : '',
      language ? `Output language: ${language}.` : '',
      style ? `Style: ${style}.` : '',
      focusPrompt?.trim() ? `Focus directive: ${focusPrompt.trim()}` : '',
    ].filter(Boolean);
    const instructions = directiveParts.join(' ');

    let llmAttemptError: string | null = null;
    const trackedLlmRunner = async (sys: string, usr: string): Promise<string> => {
      try {
        return await this.runLlm(sys, usr);
      } catch (error: unknown) {
        llmAttemptError = error instanceof Error ? error.message : String(error);
        throw error;
      }
    };

    const strictLlm = requireLlm ?? this.requireLlmForArtifacts;

    if (artifactType === 'audio_overview') {
      const lengthOpt: 'short' | 'medium' | 'deep_dive' =
        duration === 'short' ? 'short' : duration === 'detailed' ? 'deep_dive' : 'medium';
      const langCode: 'pt' | 'en' | 'es' | 'auto' =
        language === 'pt' || language === 'en' || language === 'es' ? language : 'auto';
      const castFormat: AudioCastSpec['format'] =
        style === 'lecture' ? 'monologue' : 'dialogue';

      const castSpec: AudioCastSpec = {
        format: castFormat,
        speakers:
          castFormat === 'monologue'
            ? [
                {
                  speakerId: 'spk-lead',
                  name: 'Elena',
                  role: 'expert',
                  voiceId: langCode === 'pt' ? 'pt-BR-FranciscaNeural' : 'en-US-JennyNeural',
                },
              ]
            : [
                {
                  speakerId: 'spk-host',
                  name: 'Elena',
                  role: 'moderator',
                  voiceId: langCode === 'pt' ? 'pt-BR-FranciscaNeural' : 'en-US-JennyNeural',
                },
                {
                  speakerId: 'spk-specialist',
                  name: 'Lucas',
                  role: 'expert',
                  voiceId: langCode === 'pt' ? 'pt-BR-AntonioNeural' : 'en-US-GuyNeural',
                },
              ],
      };

      let synthesizedPodcast: Awaited<ReturnType<CodexFacade['synthesizePodcast']>>;
      try {
        synthesizedPodcast = await this.facade.synthesizePodcast({
          codexId,
          title: title || `Audio Overview: ${activeSources[0]!.title}`,
          castSpec,
          userInstructions: instructions || undefined,
          llmRunner: trackedLlmRunner,
          options: {
            language: langCode,
            length: lengthOpt,
          },
        });
      } catch (error: unknown) {
        if (error instanceof AudioSynthesisUnavailableError) {
          return {
            ok: false,
            code: error.code,
            message: error.message,
          };
        }
        throw error;
      }
      const { artifact, overviewSpec } = synthesizedPodcast;

      if (strictLlm && llmAttemptError) {
        return {
          ok: false,
          code: 'llm_unavailable',
          message: `Backend LLM synthesis unavailable: ${llmAttemptError}`,
        };
      }

      const view = this.mapArtifact(artifact);
      this.sendEvent?.('codex.updated', {
        action: 'artifact_synthesized',
        codexId,
        artifactId: view.id,
      });
      return {
        ok: true,
        result: {
          artifact: view,
          overviewSpec: overviewSpec as AudioOverviewSpec,
          ...(llmAttemptError ? { llmWarning: llmAttemptError } : {}),
        },
      };
    }

    const artifact = await this.facade.synthesizeArtifact({
      codexId,
      artifactType,
      title: title || `${artifactType.replace(/_/g, ' ')}: ${activeSources[0]!.title}`,
      instructions: instructions || undefined,
      llmRunner: trackedLlmRunner,
    });

    if (strictLlm && llmAttemptError) {
      return {
        ok: false,
        code: 'llm_unavailable',
        message: `Backend LLM synthesis unavailable: ${llmAttemptError}`,
      };
    }

    const view = this.mapArtifact(artifact);
    this.sendEvent?.('codex.updated', {
      action: 'artifact_synthesized',
      codexId,
      artifactId: view.id,
    });
    return {
      ok: true,
      result: {
        artifact: view,
        ...(llmAttemptError ? { llmWarning: llmAttemptError } : {}),
      },
    };
  }
}
