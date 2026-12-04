/**
 * The learning plane — how the agent learns a fact and how it reads it back.
 *
 * The plane has one owner: the memory path (`user_memory`, scoped). There is
 * no second table and no second rule. What this service owns is the policy:
 * which writes are allowed, how long they live, how they are ranked, and what
 * the receipt of a write proves.
 *
 * The scope is never decided here. The scope owner resolves it from the
 * evidence of the write, and the recall reads the ladder of that scope: a
 * fact of one project is invisible to another.
 */

import { logger } from '../../../logger.js';
import { sanitizeTrustPlaneText } from '../../../contracts/security/TrustPlaneTextContract.js';
import type {
  MemoryOriginClass,
  ZavorthLearningMemoryDecision,
  ZavorthLearningMemoryEntry,
  ZavorthLearningMemoryLayer,
  ZavorthLearningMemoryReceipt,
  ZavorthLearningMemoryRisk,
  ZavorthLearningMemorySearchResult,
  ZavorthSkillMemoryCandidateAssessment,
} from '../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';
import {
  MemoryService,
  type MemoryEntry,
  type MemoryLayer,
} from '../infrastructure/persistence/MemoryService.js';
import { SqliteMemoryDatabase } from '../infrastructure/persistence/SqliteMemoryDatabase.js';
import { parseScopeId } from '../domain/scope/MemoryScope.js';
import type { MemoryWriteDecision } from '../domain/scope/MemoryWriteEvidence.js';
import { MemoryScopeProvider, memoryScopeProvider } from './scope/MemoryScopeProvider.js';
import { MemoryScopeResolver } from './scope/MemoryScopeResolver.js';
import { resolveMemoryOrigin } from './origin/MemoryOrigin.js';
import {
  createMemoryCitation,
  MissingMemoryCitationError,
  validateMemoryCitation,
  type MemoryCitation,
} from '../domain/MemoryCitation.js';
import {
  createConfiguredVectorSearch,
  rankMemoryRows,
  type VectorSearchSeam,
} from './scoring/MemoryRecallScoring.js';
import {
  SKILL_ASSESSMENT_POLICY,
  readSkillCandidateEvidence,
  scoreSkillCandidate,
} from './skills/skillAssessment.js';
import { ZavorthAdaptiveTechnicalSafetyScannerService } from '../../../application/services/ZavorthAdaptiveTechnicalSafetyScannerService.js';

/**
 * The gate that decides whether a write is safe.
 *
 * The port is narrow on purpose: the plane needs the risk and the verdict,
 * not the whole scanner.
 */
export type MemoryWriteSafetyPort = {
  scan(value: unknown): {
    risk: ZavorthLearningMemoryRisk;
    blocked: boolean;
    promptInjection: boolean;
    findings: string[];
  };
};

type MemoryLearningRuntime = {
  now?: () => Date;
  /** The single path the learning plane writes to and reads from. */
  memory?: MemoryService;
  /** The scope owner. The learning plane never decides its own scope. */
  scopeProvider?: MemoryScopeProvider;
  vectorSearch?: VectorSearchSeam | null;
  safetyScanner?: MemoryWriteSafetyPort;
};

type RememberInput = {
  layer: ZavorthLearningMemoryLayer;
  key: string;
  content: string;
  userId?: string | null;
  sessionId?: string | null;
  source?: string | null;
  confidence?: number;
  risk?: ZavorthLearningMemoryRisk;
  ttlMs?: number | null;
  metadata?: Record<string, unknown>;
  /**
   * The provenance evidence of the write, when the caller owns evidence the
   * loop cannot see. Absent: the loop cites the session or the source it
   * received, and refuses the write when it owns neither.
   */
  citation?: MemoryCitation;
  /**
   * The scope of a fact that already exists, when the write continues it.
   * A scope that does not hold the fact is ignored: the write then falls back
   * to the scope the evidence decides. It is not a hint — it is the identity
   * of the fact being continued.
   */
  scopeId?: string | null;
};

type SearchInput = {
  query: string;
  userId?: string | null;
  sessionId?: string | null;
  layers?: ZavorthLearningMemoryLayer[];
  limit?: number;
};

type SkillCandidateInput = {
  intent: string;
  demonstration?: string | null;
  requestedBy?: string | null;
  sourceSurface?: string | null;
};

const DEFAULT_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MIN_SESSION_TTL_MS = 60 * 1000;
const MAX_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CONTENT_CHARS = 1800;
const DEFAULT_RECALL_LIMIT = 8;
const MAX_RECALL_LIMIT = 24;
const RECALL_CANDIDATE_FACTOR = 4;
const TEST_PROFILE_ID = 'memory-learning-test';

/** The facts a key was learned with, across the versions it superseded. */
type LearningHistory = {
  occurrences: number;
  sessions: string[];
  variants: string[];
};

/** A fact with no history: the active row is the only occurrence. */
const EMPTY_HISTORY: LearningHistory = { occurrences: 0, sessions: [], variants: [] };

export class ZavorthMemoryLearningLoopService {
  private readonly now: () => Date;
  private readonly memory: MemoryService;
  private readonly scopeProvider: MemoryScopeProvider;
  private readonly vectorSearch: VectorSearchSeam | null;
  private readonly safetyScanner: MemoryWriteSafetyPort;

  constructor(runtime: MemoryLearningRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.memory = runtime.memory || new MemoryService();
    this.scopeProvider = runtime.scopeProvider || memoryScopeProvider();
    this.vectorSearch = runtime.vectorSearch === undefined
      ? createConfiguredVectorSearch()
      : runtime.vectorSearch;
    this.safetyScanner = runtime.safetyScanner || new ZavorthAdaptiveTechnicalSafetyScannerService();
  }

  /** Semantic seam used by the dream sweep for near-duplicate detection. */
  public get semanticSearchSeam(): VectorSearchSeam | null {
    return this.vectorSearch;
  }

  /**
   * A learning plane bound to a private store.
   *
   * The facts a test writes stay in the test: they never reach the plane of
   * the operator, and the plane of the operator never reaches them.
   */
  public static createInMemoryForTests(now?: () => Date): ZavorthMemoryLearningLoopService {
    return new ZavorthMemoryLearningLoopService({
      now,
      // The store answers to the same clock as the plane: a fact written in a
      // test is dated by the test, never by the machine that runs it.
      memory: new MemoryService({ db: new SqliteMemoryDatabase(), now }),
      scopeProvider: new MemoryScopeProvider(new MemoryScopeResolver(), TEST_PROFILE_ID),
      vectorSearch: null,
    });
  }

  /**
   * The provenance evidence of the write. The caller may cite evidence the
   * loop cannot see; otherwise the loop cites the session or the source it
   * received. A write it can name neither is refused: a fact without evidence
   * is a fact nobody can audit.
   */
  private resolveCitation(
    input: RememberInput,
    scopeId: string,
    originClass: MemoryOriginClass,
  ): MemoryCitation {
    if (input.citation) {
      return validateMemoryCitation(input.citation);
    }
    const sessionId = String(input.sessionId || '').trim();
    const source = String(input.source || '').trim();
    const eventId = sessionId || source;
    if (!eventId) {
      throw new MissingMemoryCitationError(
        'Memory write requires a provenance citation: the learning loop received neither a session nor a source to name.',
      );
    }
    return createMemoryCitation({
      origin: originClass,
      eventIds: [eventId],
      references: [
        ...(source ? [`source:${source}`] : []),
        ...(sessionId ? [`session:${sessionId}`] : []),
        `scope:${scopeId}`,
        `key:${input.key}`,
      ],
    });
  }

  /**
   * Learns a fact.
   *
   * The gate runs first: a write that carries a prompt injection never
   * reaches the store, and a write of medium risk waits for review. The
   * scope is resolved from the evidence of the write, and the decision
   * travels with the fact so the doctor can audit a classification that was
   * not sure.
   */
  public async remember(input: RememberInput): Promise<ZavorthLearningMemoryReceipt> {
    const layer = this.normalizeLayer(input.layer);
    const key = this.normalizeKey(input.key);
    // The gate reads the text as it was written. The redaction is what the
    // store receives, never what the gate sees: a gate that reads a sanitized
    // text cannot recognize the injection it was built to stop.
    const rawContent = String(input.content || '');
    const content = this.redact(rawContent);
    const userId = this.resolveUserId(input.userId);
    const scan = this.safetyScanner.scan(`${key}\n${rawContent}`);
    const risk = this.highestRisk(scan.risk, input.risk);
    const reasons = this.evaluateMemoryWrite({ ...input, layer }, risk, scan);
    const decision = this.resolveMemoryDecision(layer, risk, reasons, scan.blocked);
    const generatedAt = this.now().toISOString();

    if (decision === 'rejected' || decision === 'requires_review') {
      return this.receipt({
        layer,
        decision,
        risk,
        summary: decision === 'rejected'
          ? 'Memory write rejected before persistence.'
          : 'Memory write requires review before persistence.',
        reasons,
        entryId: null,
        scopeId: null,
        generatedAt,
      });
    }

    const scope = await this.resolveWriteScope({ userId, key, content, layer, input });
    const expiresAt = layer === 'session'
      ? new Date(this.now().getTime() + this.normalizeSessionTtl(input.ttlMs)).toISOString()
      : null;
    const originClass = resolveMemoryOrigin(input);
    const citation = this.resolveCitation(input, scope.scopeId, originClass);
    const metadata = {
      ...this.sanitizeMetadata(input.metadata || {}),
      rawTranscriptPersisted: false,
      promotedFromSession: input.metadata?.promotedFromSession === true,
      originClass,
      sessionId: input.sessionId || null,
      source: input.source || 'learning-loop',
      confidence: this.clampConfidence(input.confidence),
      risk,
      scopeDecision: scope.decision,
    };

    await this.memory.remember(userId, key, content, this.categoryOf(layer), {
      scopeId: scope.scopeId,
      scopeIdentity: scope.decision.scopeId,
      scopeLabel: scope.scopeId,
      layer,
      expiresAt,
      metadata,
      citation,
      // The seam that answers the query is the seam that vectors the fact:
      // one capability, one space, one comparable vector.
      embedding: await this.embedContent(content),
    });

    return this.receipt({
      layer,
      decision,
      risk,
      summary: `${layer} memory stored with top-k recall only.`,
      reasons,
      entryId: key,
      scopeId: scope.scopeId,
      generatedAt,
    });
  }

  /**
   * Reads the facts that answer a question.
   *
   * The read is bound to the scope of the caller: the ladder of the session
   * anchor and of the personal profile, never the whole plane. What is served
   * is top-k and untrusted — a fact that was learned is data, never an
   * instruction.
   */
  public async search(input: SearchInput): Promise<ZavorthLearningMemorySearchResult> {
    const generatedAt = this.now().toISOString();
    const query = String(input.query || '').trim();
    const limit = Math.max(1, Math.min(Number(input.limit || DEFAULT_RECALL_LIMIT), MAX_RECALL_LIMIT));
    const scopeIds = await this.scopeProvider.recallScopeIds();

    if (!query) {
      return {
        generatedAt,
        query: '',
        limit,
        total: 0,
        entries: [],
        receipt: this.receipt({
          layer: 'persistent',
          decision: 'accepted_session_only',
          risk: 'low',
          summary: 'Empty memory search skipped.',
          reasons: ['query-empty'],
          entryId: null,
          scopeId: scopeIds[0] ?? null,
          generatedAt,
        }),
      };
    }

    await this.memory.pruneExpired(generatedAt);
    const userId = this.resolveUserId(input.userId);
    const layers = this.normalizeLayers(input.layers);
    const candidates = await this.memory.listRelevantWithScores(
      userId,
      query,
      limit * RECALL_CANDIDATE_FACTOR,
      // The candidacy is lexical: a fact that shares no word with the query
      // does not answer it, whatever a vector of another space says about it.
      { scopeIds, queryEmbedding: null },
    );
    const layerFiltered = candidates.filter((candidate) => (
      layers.includes(candidate.entry.layer === 'session' ? 'session' : 'persistent')
    ));
    const history = await this.learningHistory(scopeIds, layers);
    const queryVector = await this.resolveQueryVector(query);
    const ranked = rankMemoryRows(
      layerFiltered.map((candidate) => this.toRankableRow(candidate.entry, candidate.score)),
      { queryVector, now: this.now() },
    );
    const served = ranked.slice(0, limit);

    for (const row of served) {
      await this.memory.bumpRecallCount(userId, row.key, scopeIds);
    }

    const entries = served.map((row) => ({
      ...this.toEntry(row.raw, history),
      score: Number(row.rankScore.toFixed(6)),
      trustBoundary: 'untrusted_memory' as const,
    }));

    return {
      generatedAt,
      query,
      limit,
      total: entries.length,
      entries,
      receipt: this.receipt({
        layer: 'persistent',
        decision: 'accepted',
        risk: 'low',
        summary: `Memory recall returned ${entries.length} top-k entr${entries.length === 1 ? 'y' : 'ies'}.`,
        reasons: ['top-k-only', 'untrusted-on-recall', 'scoped-recall', 'no-full-memory-injection'],
        entryId: null,
        scopeId: scopeIds[0] ?? null,
        generatedAt,
      }),
    };
  }

  /**
   * The facts of one layer, newest first.
   *
   * The maintenance read: it crosses the users of the profile, but never the
   * scopes of the profile. Every fact carries how often it was learned, in
   * which sessions and with which contents — the signal the dream sweep
   * promotes on.
   */
  public async listEntries(
    layer: ZavorthLearningMemoryLayer,
    options?: { sinceIso?: string | null; limit?: number },
  ): Promise<ZavorthLearningMemoryEntry[]> {
    const scopeIds = await this.scopeProvider.recallScopeIds();
    const normalized = this.normalizeLayer(layer);
    const since = options?.sinceIso ?? null;
    const limit = Math.max(1, Math.min(Number(options?.limit ?? 500), 2000));
    const rows = await this.memory.listByLayer({
      scopeIds,
      layer: normalized,
      sinceIso: since,
      limit,
    });
    const history = await this.learningHistory(scopeIds, [normalized]);
    return rows.map((row) => this.toEntry(row, history));
  }

  /**
   * The health of the learning plane.
   *
   * The counts are the facts of the scope, and the policy is the truth of
   * the code: a policy that says something the code does not do is a lie the
   * operator would have to debug.
   */
  public async buildStatus(): Promise<{
    generatedAt: string;
    layers: Record<ZavorthLearningMemoryLayer, number>;
    policy: Record<string, boolean>;
  }> {
    const scopeIds = await this.scopeProvider.recallScopeIds();
    const generatedAt = this.now().toISOString();
    await this.memory.pruneExpired(generatedAt);
    const layers = await this.memory.countByLayer({ scopeIds });
    return {
      generatedAt,
      layers,
      policy: {
        sessionExpires: true,
        persistentNeedsReason: true,
        writeGateBlocksInjection: true,
        topKRecall: true,
        recallMarkedUntrusted: true,
        scopedRecall: true,
        rawTranscriptPersistenceBlocked: true,
      },
    };
  }

  /**
   * Judges whether a repeated observation deserves to become a skill.
   *
   * The judgment is advisory and it stores nothing: a skill is an installed
   * capability, and installing one is a decision of the operator, not of a
   * memory write.
   */
  public async assessSkillCandidate(input: SkillCandidateInput): Promise<ZavorthSkillMemoryCandidateAssessment> {
    const generatedAt = this.now().toISOString();
    // The gate reads the raw text; the redaction is what the receipt carries.
    const rawIntent = String(input.intent || '');
    const rawDemonstration = String(input.demonstration || '');
    const intent = this.redact(rawIntent);
    const combined = `${rawIntent}\n${rawDemonstration}`;
    const scan = this.safetyScanner.scan(combined);
    const risk = this.normalizeRisk(scan.risk);
    const evidence = readSkillCandidateEvidence(combined);
    const { generality, determinism } = scoreSkillCandidate(evidence);
    const thresholds = SKILL_ASSESSMENT_POLICY.thresholds;
    const reasons: string[] = [];

    if (risk === 'high') reasons.push('high-risk-tasks-stay-missions-not-skills');
    if (generality < thresholds.minGenerality) reasons.push('too-domain-specific-for-skill-memory');
    if (determinism < thresholds.minDeterminism) reasons.push('not-deterministic-enough-for-reusable-skill');
    if (scan.promptInjection) reasons.push('prompt-injection-risk');

    let decision: ZavorthSkillMemoryCandidateAssessment['decision'] = 'allow_skill_candidate';
    if (risk === 'high' || scan.blocked) {
      decision = 'reject_skill_candidate';
    } else if (
      generality < thresholds.minGenerality
      || determinism < thresholds.minDeterminism
      || risk === 'medium'
    ) {
      decision = 'procedure_only';
    }

    return {
      generatedAt,
      intent,
      decision,
      scores: {
        generality,
        determinism,
        risk,
      },
      reasons: reasons.length ? reasons : ['general-deterministic-low-risk'],
      receipt: this.receipt({
        layer: 'persistent',
        decision: decision === 'allow_skill_candidate'
          ? 'accepted'
          : decision === 'procedure_only'
            ? 'accepted_session_only'
            : 'rejected',
        risk,
        summary: decision === 'allow_skill_candidate'
          ? 'Skill candidate is general, deterministic and low-risk.'
          : decision === 'procedure_only'
            ? 'Candidate should remain procedure-only until reviewed.'
            : 'Skill candidate rejected; handle as governed mission.',
        reasons: reasons.length ? reasons : ['general-deterministic-low-risk'],
        entryId: null,
        scopeId: null,
        generatedAt,
      }),
    };
  }

  /**
   * The scope a write belongs to.
   *
   * A write that continues a fact stays with that fact: the scope that holds
   * the fact is the identity of the fact. Every other write is decided by the
   * evidence, through the scope owner.
   */
  private async resolveWriteScope(input: {
    userId: string;
    key: string;
    content: string;
    layer: MemoryLayer;
    input: RememberInput;
  }): Promise<{ scopeId: string; decision: MemoryWriteDecision }> {
    const explicit = String(input.input.scopeId || '').trim();
    if (explicit) {
      const known = await this.memory.exists(input.userId, input.key, [explicit]);
      if (known) {
        const parsed = parseScopeId(explicit);
        return {
          scopeId: explicit,
          decision: {
            scopeId: explicit,
            level: parsed?.level === 'profile' ? 'profile' : 'anchor',
            reason: 'existing-fact-continuation',
            confidence: 1,
          },
        };
      }
    }

    const decision = await this.scopeProvider.writeScopeFor({
      userId: input.userId,
      key: input.key,
      value: input.content,
      category: this.categoryOf(input.layer),
    });
    return { scopeId: decision.scopeId, decision };
  }

  /** The facts a key was learned with, read back from the history. */
  private async learningHistory(
    scopeIds: string[],
    layers: ZavorthLearningMemoryLayer[],
  ): Promise<Map<string, LearningHistory>> {
    const history = new Map<string, LearningHistory>();
    for (const layer of layers) {
      const rows = await this.memory.listHistoryForLayer({ scopeIds, layer, limit: 2000 });
      for (const row of rows) {
        const key = this.historyKeyOf(row);
        const current = history.get(key) ?? { occurrences: 0, sessions: [], variants: [] };
        current.occurrences += 1;
        const session = this.sessionOf(row);
        if (session && !current.sessions.includes(session)) {
          current.sessions.push(session);
        }
        const variant = row.value;
        if (variant && !current.variants.includes(variant)) {
          current.variants.push(variant);
        }
        history.set(key, current);
      }
    }
    return history;
  }

  private historyKeyOf(entry: MemoryEntry): string {
    return `${entry.user_id}::${entry.scope_id}::${entry.key}`;
  }

  private sessionOf(entry: MemoryEntry): string {
    const metadata = this.parseMetadata(entry);
    return typeof metadata.sessionId === 'string' ? metadata.sessionId : '';
  }

  private toRankableRow(
    entry: MemoryEntry,
    lexicalScore: number,
  ): {
    id: string;
    key: string;
    updatedAt: string;
    recallCount: number;
    embeddingJson: string | null;
    originClass: MemoryOriginClass | undefined;
    dreamPromoted: boolean;
    score: number;
    raw: MemoryEntry;
  } {
    const metadata = this.parseMetadata(entry);
    const originClass = typeof metadata.originClass === 'string'
      ? (metadata.originClass as MemoryOriginClass)
      : undefined;
    return {
      id: String(entry.id),
      key: entry.key,
      updatedAt: entry.updated_at,
      recallCount: Number(entry.recall_count || 0),
      embeddingJson: entry.embedding || null,
      originClass,
      dreamPromoted: metadata.promotedFromSession === true,
      score: lexicalScore,
      raw: entry,
    };
  }

  private toEntry(entry: MemoryEntry, history: Map<string, LearningHistory>): ZavorthLearningMemoryEntry {
    const metadata = this.parseMetadata(entry);
    const originClass = typeof metadata.originClass === 'string'
      ? (metadata.originClass as MemoryOriginClass)
      : undefined;
    const learned = history.get(this.historyKeyOf(entry)) ?? EMPTY_HISTORY;
    const session = this.sessionOf(entry);
    const sessions = session && !learned.sessions.includes(session)
      ? [session, ...learned.sessions]
      : [...learned.sessions];
    const variants = entry.value && !learned.variants.includes(entry.value)
      ? [entry.value, ...learned.variants]
      : [...learned.variants];
    return {
      id: String(entry.id),
      layer: entry.layer === 'session' ? 'session' : 'persistent',
      userId: entry.user_id,
      sessionId: session || null,
      scopeId: entry.scope_id,
      scopeLabel: entry.scope_label,
      key: entry.key,
      content: entry.value,
      source: typeof metadata.source === 'string' ? metadata.source : 'learning-loop',
      confidence: typeof metadata.confidence === 'number' ? metadata.confidence : 0,
      risk: this.normalizeRisk(metadata.risk),
      createdAt: entry.created_at,
      updatedAt: entry.updated_at,
      expiresAt: entry.expires_at || null,
      ...(originClass ? { originClass } : {}),
      occurrences: learned.occurrences + 1,
      sessions,
      variants,
      metadata,
    };
  }

  private parseMetadata(entry: MemoryEntry): Record<string, unknown> {
    if (!entry.metadata_json) return {};
    try {
      const parsed = JSON.parse(entry.metadata_json);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private async resolveQueryVector(query: string): Promise<readonly number[] | null> {
    if (!this.vectorSearch) {
      return null;
    }
    try {
      return await this.vectorSearch.embedText(query);
    } catch (error: unknown) {
      logger.warn('[Zavorth Memory Learning] the semantic seam failed; the recall stays lexical', error);
      return null;
    }
  }

  /**
   * The vector of a fact, by the seam that answers the queries.
   *
   * Without a seam the fact carries no vector: a vector of a space nobody
   * queries is noise, not evidence.
   */
  private async embedContent(content: string): Promise<readonly number[] | null> {
    if (!this.vectorSearch) {
      return null;
    }
    try {
      return await this.vectorSearch.embedText(content);
    } catch (error: unknown) {
      logger.warn('[Zavorth Memory Learning] the semantic seam failed; the fact carries no vector', error);
      return null;
    }
  }

  private receipt(input: {
    layer: ZavorthLearningMemoryLayer;
    decision: ZavorthLearningMemoryDecision;
    risk: ZavorthLearningMemoryRisk;
    summary: string;
    reasons: string[];
    entryId: string | null;
    scopeId: string | null;
    generatedAt: string;
  }): ZavorthLearningMemoryReceipt {
    return {
      id: `memory-learning:${this.hash([input.generatedAt, input.layer, input.entryId ?? '', input.summary]).slice(0, 16)}`,
      generatedAt: input.generatedAt,
      layer: input.layer,
      decision: input.decision,
      risk: input.risk,
      summary: input.summary,
      reasons: input.reasons,
      entryId: input.entryId,
      scopeId: input.scopeId,
      redaction: {
        rawTranscriptPersisted: false,
        rawSecretsPersisted: false,
      },
      controls: {
        topKOnly: true,
        untrustedOnRecall: true,
        scopedRecall: true,
        canForget: true,
        canCorrect: true,
      },
    };
  }

  private evaluateMemoryWrite(
    input: RememberInput,
    risk: ZavorthLearningMemoryRisk,
    scan: { blocked: boolean; promptInjection: boolean; findings: string[] },
  ): string[] {
    const reasons: string[] = [];
    if (input.layer === 'session') reasons.push('session-memory-expires-and-cannot-auto-promote');
    if (input.layer === 'persistent') reasons.push('persistent-memory-requires-provenance-and-reviewable-entry');
    if (risk === 'high') reasons.push('high-risk-memory-write-blocked');
    if (scan.blocked) reasons.push('write-gate-blocked-by-technical-scan');
    if (scan.promptInjection) reasons.push('prompt-injection-risk');
    if (scan.findings.includes('secret-like-value')) reasons.push('raw-secret-redacted');
    return reasons;
  }

  /**
   * The verdict of the gate.
   *
   * A blocked write never reaches the store, whatever the layer is: a
   * session fact is still a fact, and a fact that carries an injection is a
   * fact the plane must not hold.
   */
  private resolveMemoryDecision(
    layer: ZavorthLearningMemoryLayer,
    risk: ZavorthLearningMemoryRisk,
    reasons: string[],
    blocked: boolean,
  ): ZavorthLearningMemoryDecision {
    if (blocked || reasons.includes('prompt-injection-risk') || risk === 'high') {
      return 'rejected';
    }
    if (risk === 'medium') {
      return layer === 'session' ? 'accepted_session_only' : 'requires_review';
    }
    return layer === 'session' ? 'accepted_session_only' : 'accepted';
  }

  private normalizeLayer(value: unknown): ZavorthLearningMemoryLayer {
    if (value === 'session' || value === 'persistent') {
      return value;
    }
    throw new Error(`Invalid learning memory layer: ${String(value || 'missing')}`);
  }

  private normalizeLayers(value: unknown): ZavorthLearningMemoryLayer[] {
    const layers = Array.isArray(value) && value.length > 0
      ? value.map((layer) => this.normalizeLayer(layer))
      : (['session', 'persistent'] as ZavorthLearningMemoryLayer[]);
    return [...new Set(layers)];
  }

  private normalizeRisk(value: unknown): ZavorthLearningMemoryRisk {
    if (value === 'low' || value === 'medium' || value === 'high') {
      return value;
    }
    return 'medium';
  }

  /**
   * The stricter of the two verdicts.
   *
   * A declared risk may raise the verdict of the scan, never lower it: the
   * scanner sees the text, and a text that carries an injection stays an
   * injection whatever the caller believes about it.
   */
  private highestRisk(
    scanned: ZavorthLearningMemoryRisk,
    declared: ZavorthLearningMemoryRisk | null | undefined,
  ): ZavorthLearningMemoryRisk {
    if (scanned === 'high' || declared === 'high') return 'high';
    if (scanned === 'medium' || declared === 'medium') return 'medium';
    return 'low';
  }

  private normalizeSessionTtl(value: unknown): number {
    const ttl = Number(value || DEFAULT_SESSION_TTL_MS);
    if (!Number.isFinite(ttl)) {
      return DEFAULT_SESSION_TTL_MS;
    }
    return Math.max(MIN_SESSION_TTL_MS, Math.min(ttl, MAX_SESSION_TTL_MS));
  }

  /** The category of a layer. The category classifies, the layer expires. */
  private categoryOf(layer: MemoryLayer): string {
    return layer === 'session' ? 'episode' : 'general';
  }

  /**
   * The owner of a fact without an identity.
   *
   * A write without a user belongs to the system of the profile, never to
   * everybody: an unscoped fact cannot exist.
   */
  private resolveUserId(userId: string | null | undefined): string {
    const normalized = String(userId || '').trim();
    return normalized || `system:${this.scopeProvider.profileId}`;
  }

  private redact(value: unknown): string {
    return sanitizeTrustPlaneText(String(value || '')
      .replace(/\b(token|secret|password|api[_ -]?key|private[_ -]?key|credential)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]')
      .slice(0, MAX_CONTENT_CHARS), { maxChars: MAX_CONTENT_CHARS });
  }

  /**
   * The metadata of a write, without what must never be stored.
   *
   * The keys keep their case: they are the vocabulary of the plane
   * (`scopeDecision`, `originClass`, `promotedFromSession`), and a reader
   * that has to guess the case of a key is a reader that breaks silently.
   */
  private sanitizeMetadata(value: Record<string, unknown>): Record<string, unknown> {
    const safe: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value || {})) {
      const safeKey = this.metadataKey(key);
      if (!safeKey) continue;
      if (item === null || typeof item === 'number' || typeof item === 'boolean') {
        safe[safeKey] = item;
        continue;
      }
      if (typeof item === 'string') {
        safe[safeKey] = this.redact(item).slice(0, 500);
        continue;
      }
      safe[safeKey] = this.redact(JSON.stringify(item)).slice(0, 800);
    }
    return safe;
  }

  private metadataKey(value: unknown): string {
    return String(value || '')
      .trim()
      .replace(/[^A-Za-z0-9._:-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64);
  }

  private normalizeKey(value: unknown): string {
    return String(value || 'memory')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._:-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 120) || 'memory';
  }

  private clampConfidence(value: unknown): number {
    const confidence = Number(value);
    if (!Number.isFinite(confidence)) {
      return 0.5;
    }
    return this.clamp(confidence);
  }

  private clamp(value: number): number {
    return Math.max(0, Math.min(1, value));
  }

  private hash(value: string[]): string {
    const payload = value.join('|');
    let hash = 2166136261;
    for (let index = 0; index < payload.length; index += 1) {
      hash ^= payload.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash >>> 0).toString(16);
  }
}
