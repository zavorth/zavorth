import {
  WorkspaceOperationalMemoryService,
  type WorkspaceOperationalMemory,
} from './services/WorkspaceOperationalMemoryService.js';
import type { GatewaySessionSnapshot } from '../../surface/infrastructure/session/GatewaySessionService.js';
import { GatewaySessionReadModelService } from '../../surface/infrastructure/session/GatewaySessionReadModelService.js';
import { MemoryService, type MemoryEntry } from '../infrastructure/persistence/MemoryService.js';
import { memoryScopeProvider } from './scope/MemoryScopeProvider.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type {
  SessionReplayArtifactSnapshot,
  SessionReplaySnapshot,
} from '../../surface/application/services/session/SessionReplayService.js';
import path from 'node:path';
import {
  type IMemoryRecallScorer,
  type MemoryCandidate,
  type RecallAuditReceipt,
} from '../../../contracts/memory/MemoryRecallScorerContract.js';
import { MemoryRecallScorer } from './scoring/MemoryRecallScorer.js';
import type {
  IMemoryTrustLedger,
  MemoryTrustEntry,
} from '../../../contracts/memory/MemoryTrustLedgerContract.js';
import { MemoryTrustLedger } from '../infrastructure/persistence/MemoryTrustLedger.js';
import crypto from 'node:crypto';
import type { RecallCausalLineage, RecallCausalTrace } from '../../../contracts/memory/MemoryCausalLineageContract.js';
import {
  resolveMemoryScoringRuntime,
  type RecallScoringMode,
  type RecallScoringSource,
} from '../../../shared/config/recallScoringMode.js';

type GatewaySessionReadModelLike = Pick<GatewaySessionReadModelService, 'buildSnapshot' | 'buildSnapshotFast'>;
type MemoryServiceLike =
  Pick<MemoryService, 'listAll' | 'listRelevant'>
  & Partial<Pick<MemoryService, 'listHistoricalRelevant'>>;
type WorkspaceOperationalMemoryLike = Pick<WorkspaceOperationalMemoryService, 'getMemory'>;
export type KnowledgeGraphMemoryLike = {
  hybridSearch(queryText: string, options?: { maxEntities?: number; maxHops?: number }): {
    entities: readonly { entityId: string; label: string; type: string; tier: string; confidence: number; createdAt?: string }[];
    subgraphs: readonly unknown[];
  };
  listEntities(): readonly unknown[];
  listRelations(): readonly unknown[];
  listReconciliationReceipts?(): readonly { oldEntityId?: string }[];
};

type ZavorthMemoryPlaneRuntime = {
  now?: () => Date;
  gatewaySessionReadModelService?: GatewaySessionReadModelLike | null;
  memoryService?: MemoryServiceLike | null;
  workspaceOperationalMemoryService?: WorkspaceOperationalMemoryLike | null;
  knowledgeGraphMemoryService?: KnowledgeGraphMemoryLike | null;
  memoryRecallScorer?: IMemoryRecallScorer | null;
  memoryTrustLedger?: IMemoryTrustLedger | null;
  trustLedgerPersistencePath?: string;
  enableRecallScorer?: boolean;
  recallScoringYamlValue?: RecallScoringMode | null;
  isFreshInstall?: boolean | null;
};

type ZavorthMemoryPlaneInput = {
  userId?: string | null;
  platform?: string | null;
  chatId?: string | null;
  sessionId?: string | null;
  sourceUserId?: string | null;
  query?: string | null;
  workspaceHint?: string | null;
};

export type ZavorthMemoryPlaneEntry = {
  key: string;
  value: string;
  category: string;
  updatedAt: string | null;
};

export type ZavorthMemoryPlaneTimelineEntry = {
  id: string;
  label: string;
  kind: 'memory' | 'artifact' | 'workflow' | 'workspace';
  status: 'current' | 'historical';
  happenedAt: string | null;
  category: string | null;
  source: string;
  summary: string;
};

export type ZavorthMemoryPlaneConflict = {
  key: string;
  category: string | null;
  currentValue: string;
  previousValue: string;
  detectedAt: string | null;
  reason: string;
};

export type ZavorthMemoryPlaneSnapshot = {
  generatedAt: string;
  summary: {
    persistedMemories: number;
    relevantMemories: number;
    memoriesUsed?: number;
    replayTasks: number;
    workflowRuns: number;
    artifacts: number;
    workspaceSignals: number;
    timelineEvents: number;
    historicalEvents: number;
    changedFacts: number;
    graphEntities?: number;
    graphRelations?: number;
  };
  memory: {
    recent: ZavorthMemoryPlaneEntry[];
    relevant: ZavorthMemoryPlaneEntry[];
    categories: string[];
    vectorRecall: boolean;
  };
  timeline: {
    recent: ZavorthMemoryPlaneTimelineEntry[];
    conflicts: ZavorthMemoryPlaneConflict[];
    latestHistoricalAt: string | null;
  };
  replay: SessionReplaySnapshot | null;
  /**
   * Where this read was bound. The workspace is a fact of the scope: the
   * session continuity first, the scope of the profile when the session
   * knows none.
   */
  scope: {
    workspace: string | null;
  };
  artifacts: {
    recent: SessionReplayArtifactSnapshot[];
    kinds: string[];
    latestLabel: string | null;
    reusableCount: number;
  };
  workspace: {
    workspace: string;
    summary: string;
    recentArtifacts: Array<{
      name: string;
      kind: string;
      summary: string | null;
      createdAt: string;
    }>;
    recentWorkflowRuns: Array<{
      workflow: string;
      status: string;
      updatedAt: string;
      primaryArtifactName: string | null;
    }>;
    continuityRecommendations: Array<{
      label: string;
      reason: string;
      kind: string;
    }>;
    workflowRecommendations: Array<{
      workflow: string;
      rationale: string;
    }>;
  } | null;
  suggestedActions: Array<{
    id: string;
    label: string;
    command: string;
    reason: string;
    kind: 'resume' | 'artifact' | 'memory' | 'workspace';
  }>;
  narrative: {
    headline: string;
    operatorSummary: string;
  };
  lastRecallReceipt?: RecallAuditReceipt | null;
  lastRecallCausalTrace?: RecallCausalTrace | null;
};

async function withLedgerBatch<T>(ledger: IMemoryTrustLedger | null, work: () => Promise<T>): Promise<T> {
  if (!ledger || typeof ledger.beginBatch !== 'function' || typeof ledger.endBatch !== 'function') {
    return work();
  }
  ledger.beginBatch();
  try {
    return await work();
  } finally {
    await ledger.endBatch();
  }
}

export class ZavorthMemoryPlaneService {
  private readonly now: () => Date;
  private readonly sessionReadModel: GatewaySessionReadModelLike | null;
  private readonly memoryService: MemoryServiceLike | null;
  private readonly workspaceOperationalMemory: WorkspaceOperationalMemoryLike | null;
  private readonly knowledgeGraphMemory: KnowledgeGraphMemoryLike | null;
  private readonly recallScorer: IMemoryRecallScorer;
  private readonly trustLedger: IMemoryTrustLedger | null;
  private readonly recallScoringMode: RecallScoringMode;
  private readonly recallScoringSource: RecallScoringSource;
  private readonly enableRecallScorer: boolean;
  private lastRecallReceipt: RecallAuditReceipt | null = null;
  private lastRecallCausalTrace: RecallCausalTrace | null = null;

  constructor(runtime: ZavorthMemoryPlaneRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.sessionReadModel = runtime.gatewaySessionReadModelService || null;
    this.memoryService = runtime.memoryService || null;
    this.workspaceOperationalMemory = runtime.workspaceOperationalMemoryService || null;
    this.knowledgeGraphMemory = runtime.knowledgeGraphMemoryService || null;
    const defaultPersistencePath =
      runtime.trustLedgerPersistencePath ||
      path.join(process.cwd(), 'data', 'memory', 'trust-ledger.json');
    this.trustLedger =
      runtime.memoryTrustLedger === null
        ? null
        : (runtime.memoryTrustLedger ||
            new MemoryTrustLedger({
              clock: this.now,
              persistencePath: defaultPersistencePath,
            }));
    this.recallScorer =
      runtime.memoryRecallScorer ||
      new MemoryRecallScorer({
        clock: this.now,
        trustLedger: this.trustLedger || undefined,
      });
    const scoringResolution =
      typeof runtime.enableRecallScorer === 'boolean'
        ? {
            mode: (runtime.enableRecallScorer ? 'live' : 'flag') as RecallScoringMode,
            source: 'runtime-override' as const,
            yamlValue: runtime.recallScoringYamlValue ?? null,
          }
        : resolveMemoryScoringRuntime({
            yamlValue: runtime.recallScoringYamlValue ?? null,
            isFreshInstall: runtime.isFreshInstall ?? null,
          });
    this.enableRecallScorer = scoringResolution.mode === 'live';
    this.recallScoringMode = scoringResolution.mode;
    this.recallScoringSource = scoringResolution.source;
  }

  public getKnowledgeGraph(): KnowledgeGraphMemoryLike | null {
    return this.knowledgeGraphMemory;
  }

  public getTrustLedger(): IMemoryTrustLedger | null {
    return this.trustLedger;
  }

  public getRecallScorer(): IMemoryRecallScorer {
    return this.recallScorer;
  }

  public isRecallScorerEnabled(): boolean {
    return this.enableRecallScorer;
  }

  public getRecallScoringMode(): RecallScoringMode {
    return this.recallScoringMode;
  }

  public getRecallScoringSource(): RecallScoringSource {
    return this.recallScoringSource;
  }

  public async recordMemoryFeedback(
    memoryKey: string,
    signal: 'grounded_helpful' | 'unhelpful',
  ): Promise<MemoryTrustEntry | null> {
    if (!this.trustLedger) {
      return null;
    }
    if (signal === 'grounded_helpful') {
      return this.trustLedger.recordGrounded(memoryKey);
    }
    return this.trustLedger.recordUnhelpful(memoryKey);
  }

  public async recordMemoryGrounded(memoryKey: string): Promise<MemoryTrustEntry | null> {
    return this.recordMemoryFeedback(memoryKey, 'grounded_helpful');
  }

  public async recordMemoryUnhelpful(memoryKey: string): Promise<MemoryTrustEntry | null> {
    return this.recordMemoryFeedback(memoryKey, 'unhelpful');
  }

  public async queryRelevantMemories(userId: string | null, query: string): Promise<MemoryEntry[]> {
    return this.readRelevantMemories(userId, query);
  }

  public buildSnapshotFast(input: ZavorthMemoryPlaneInput = {}): ZavorthMemoryPlaneSnapshot {
    const session = this.sessionReadModel?.buildSnapshotFast({
      userId: input.userId || null,
      platform: input.platform || null,
      chatId: input.chatId || null,
      sessionId: input.sessionId || null,
      sourceUserId: input.sourceUserId || null,
    }) || null;

    return this.composeSnapshot({
      session,
      recentMemories: [],
      relevantMemories: [],
      historicalRelevantMemories: [],
      workspaceMemory: null,
      workspace: null,
    });
  }

  public async buildSnapshot(input: ZavorthMemoryPlaneInput = {}): Promise<ZavorthMemoryPlaneSnapshot> {
    const session = this.sessionReadModel
      ? await this.sessionReadModel.buildSnapshot({
          userId: input.userId || null,
          platform: input.platform || null,
          chatId: input.chatId || null,
          sessionId: input.sessionId || null,
          sourceUserId: input.sourceUserId || null,
        })
      : null;
    const workspace = await this.resolveWorkspace(session);
    const userId = String(input.userId || session?.runtimeUserId || '').trim() || null;
    const relevantQuery = this.buildRelevantMemoryQuery(session, workspace, input.query);

    const [recentMemories, relevantMemories, historicalRelevantMemories, workspaceMemory] = await Promise.all([
      this.readRecentMemories(userId),
      this.readRelevantMemories(userId, relevantQuery),
      this.readHistoricalRelevantMemories(userId, relevantQuery),
      this.readWorkspaceMemory(workspace, userId),
    ]);

    return this.composeSnapshot({
      session,
      recentMemories,
      relevantMemories,
      historicalRelevantMemories,
      workspaceMemory,
      workspace,
    });
  }

  private composeSnapshot(input: {
    session: GatewaySessionSnapshot | null;
    recentMemories: MemoryEntry[];
    relevantMemories: MemoryEntry[];
    historicalRelevantMemories: MemoryEntry[];
    workspaceMemory: WorkspaceOperationalMemory | null;
    workspace: string | null;
  }): ZavorthMemoryPlaneSnapshot {
    const relevantMemories = this.mergeRelevantMemories(
      input.relevantMemories,
      input.historicalRelevantMemories,
    );
    const replay = input.session?.replay || null;
    const artifacts = replay?.recentArtifacts || this.collectArtifactsFromSession(input.session);
    const workspace = input.workspaceMemory
      ? {
          workspace: input.workspaceMemory.workspace,
          summary: input.workspaceMemory.summary,
          recentArtifacts: (input.workspaceMemory.recent_artifacts || []).slice(0, 3).map((artifact) => ({
            name: artifact.name,
            kind: artifact.kind,
            summary: artifact.summary || null,
            createdAt: artifact.created_at,
          })),
          recentWorkflowRuns: (input.workspaceMemory.recent_workflow_runs || []).slice(0, 3).map((run) => ({
            workflow: run.workflow_name,
            status: run.status,
            updatedAt: run.updated_at,
            primaryArtifactName: run.primary_artifact_name || null,
          })),
          continuityRecommendations: (input.workspaceMemory.continuity_recommendations || []).slice(0, 3).map((entry) => ({
            label: entry.label,
            reason: entry.reason,
            kind: entry.kind,
          })),
          workflowRecommendations: (input.workspaceMemory.workflow_recommendations || []).slice(0, 3).map((entry) => ({
            workflow: entry.workflow,
            rationale: entry.rationale,
          })),
        }
      : null;
    const categories = Array.from(new Set(input.recentMemories.map((entry) => String(entry.category || '').trim()).filter(Boolean)));
    const timeline = this.buildTimeline({
      recentMemories: input.recentMemories,
      relevantMemories,
      artifacts,
      workspace,
    });
    const suggestedActions = this.buildSuggestedActions({
      session: input.session,
      replay,
      artifacts,
      workspace,
      recentMemories: input.recentMemories,
      workspacePath: input.workspace,
      timelineConflicts: timeline.conflicts,
    });

    return {
      generatedAt: this.now().toISOString(),
      summary: {
        persistedMemories: input.recentMemories.length,
        relevantMemories: relevantMemories.length,
        memoriesUsed: relevantMemories.length,
        replayTasks: replay?.stats?.tasks || 0,
        workflowRuns: replay?.stats?.workflowRuns || 0,
        artifacts: artifacts.length,
        workspaceSignals:
          (workspace?.continuityRecommendations.length || 0)
          + (workspace?.workflowRecommendations.length || 0)
          + (workspace?.recentArtifacts.length || 0),
        timelineEvents: timeline.recent.length,
        historicalEvents: timeline.recent.filter((entry) => entry.status === 'historical').length,
        changedFacts: timeline.conflicts.length,
        graphEntities: this.knowledgeGraphMemory ? this.knowledgeGraphMemory.listEntities().length : 0,
        graphRelations: this.knowledgeGraphMemory ? this.knowledgeGraphMemory.listRelations().length : 0,
      },
      memory: {
        recent: input.recentMemories.slice(0, 5).map((entry) => this.serializeMemoryEntry(entry)),
        relevant: relevantMemories.slice(0, 5).map((entry) => this.serializeMemoryEntry(entry)),
        categories,
        vectorRecall: Boolean(this.memoryService),
      },
      timeline,
      replay,
      scope: {
        workspace: input.workspace,
      },
      artifacts: {
        recent: artifacts.slice(0, 4),
        kinds: Array.from(new Set(artifacts.map((artifact) => String(artifact.kind || '').trim()).filter(Boolean))).slice(0, 6),
        latestLabel: artifacts[0]?.label || null,
        reusableCount: artifacts.length,
      },
      workspace,
      suggestedActions,
      narrative: {
        headline: 'Memory, Replay, Timeline & Artifacts',
        operatorSummary: this.buildOperatorSummary({
          replay,
          artifacts,
          workspace,
          recentMemories: input.recentMemories,
          relevantMemories,
          timeline,
        }),
      },
      lastRecallReceipt: this.lastRecallReceipt || null,
      lastRecallCausalTrace: this.lastRecallCausalTrace || null,
    };
  }

  public getLastRecallReceipt(): RecallAuditReceipt | null {
    return this.lastRecallReceipt;
  }

  public getLastRecallCausalTrace(): RecallCausalTrace | null {
    return this.lastRecallCausalTrace;
  }

  private buildSuggestedActions(input: {
    session: GatewaySessionSnapshot | null;
    replay: SessionReplaySnapshot | null;
    artifacts: SessionReplayArtifactSnapshot[];
    workspace: ZavorthMemoryPlaneSnapshot['workspace'];
    recentMemories: MemoryEntry[];
    workspacePath: string | null;
    timelineConflicts: ZavorthMemoryPlaneConflict[];
  }): ZavorthMemoryPlaneSnapshot['suggestedActions'] {
    const actions: ZavorthMemoryPlaneSnapshot['suggestedActions'] = [];
    const sessionTarget = String(input.session?.sessionId || input.session?.chatId || '').trim();

    if (input.replay?.recommendedEntry?.targetId && sessionTarget) {
      actions.push({
        id: 'replay-resume',
        label: input.replay.recommendedEntry.label,
        command: `/sessionhistory ${sessionTarget}`,
        reason: input.replay.recommendedEntry.reason,
        kind: 'resume',
      });
    }

    if (input.artifacts[0] && sessionTarget) {
      actions.push({
        id: 'artifact-resume',
        label: `resume a partir de ${input.artifacts[0].label}`,
        command: `/sessionhistory ${sessionTarget}`,
        reason: input.artifacts[0].summary || 'A recent delivery is ready for reuse.',
        kind: 'artifact',
      });
    }

    if (!input.recentMemories.length) {
      actions.push({
        id: 'memory-seed',
        label: 'Semear memory persistente',
        command: '/remember <chave> <value>',
        reason: 'There are no persistent memories registered for this operator yet.',
        kind: 'memory',
      });
    }

    if (!input.workspace && input.workspacePath) {
      actions.push({
        id: 'workspace-build',
        label: 'Materializar memory operational',
        command: '/task review workspace current',
        reason: 'The focused workspace has not become reusable operational memory yet.',
        kind: 'workspace',
      });
    }

    if (input.timelineConflicts.length > 0) {
      actions.push({
        id: 'memory-conflict-review',
        label: 'review fatos que mudaram',
        command: '/memoryplane',
        reason: `${input.timelineConflicts.length} fact(s) changed and now appear as history in context.`,
        kind: 'memory',
      });
    }

    return actions.slice(0, 4);
  }

  private buildOperatorSummary(input: {
    replay: SessionReplaySnapshot | null;
    artifacts: SessionReplayArtifactSnapshot[];
    workspace: ZavorthMemoryPlaneSnapshot['workspace'];
    recentMemories: MemoryEntry[];
    relevantMemories: MemoryEntry[];
    timeline: ZavorthMemoryPlaneSnapshot['timeline'];
  }): string {
    const parts = [
      input.replay ? `${input.replay.stats?.tasks || 0} task(s) no replay`
        : 'without replay relevante',
      input.artifacts.length ? `${input.artifacts.length} artifact(s) reutilizavel(is)`
        : 'without recent artifacts',
      input.recentMemories.length ? `${input.recentMemories.length} persistent memory item(s)`
        : 'without memory persistente',
    ];

    if (input.relevantMemories.length) {
      parts.push(`${input.relevantMemories.length} relevant memory item(s) for current context`);
    }
    if (input.workspace) {
      parts.push(`workspace ${input.workspace.workspace} com memory operational ready`);
    }
    if (input.timeline.conflicts.length) {
      parts.push(`${input.timeline.conflicts.length} fato(s) mudaram e seguem visible na timeline`);
    }

    return parts.join(' | ');
  }

  private buildTimeline(input: {
    recentMemories: MemoryEntry[];
    relevantMemories: MemoryEntry[];
    artifacts: SessionReplayArtifactSnapshot[];
    workspace: ZavorthMemoryPlaneSnapshot['workspace'];
  }): ZavorthMemoryPlaneSnapshot['timeline'] {
    const entries: ZavorthMemoryPlaneTimelineEntry[] = [];
    const recentFactIds = new Set<string>();

    for (const entry of input.recentMemories.slice(0, 5)) {
      const factId = `${entry.key}::${entry.value}`;
      recentFactIds.add(factId);
      entries.push({
        id: `memory-current:${entry.key}:${entry.updated_at || entry.created_at || 'na'}`,
        label: entry.key,
        kind: 'memory',
        status: 'current',
        happenedAt: this.resolveMemoryEventTimestamp(entry),
        category: entry.category || null,
        source: 'memory.recent',
        summary: entry.value,
      });
    }

    for (const entry of input.relevantMemories.slice(0, 5)) {
      const factId = `${entry.key}::${entry.value}`;
      if (recentFactIds.has(factId)) {
        continue;
      }

      entries.push({
        id: `memory-historical:${entry.key}:${entry.archived_at || entry.updated_at || entry.created_at || 'na'}`,
        label: entry.key,
        kind: 'memory',
        status: 'historical',
        happenedAt: this.resolveMemoryEventTimestamp(entry),
        category: entry.category || null,
        source: entry.archived_at ? 'memory.history' : 'memory.relevant',
        summary: entry.value,
      });
    }

    for (const artifact of input.artifacts.slice(0, 3)) {
      entries.push({
        id: `artifact:${artifact.id}`,
        label: artifact.label,
        kind: 'artifact',
        status: 'current',
        happenedAt: artifact.createdAt || null,
        category: artifact.kind || null,
        source: 'replay.artifact',
        summary: artifact.summary || 'Artifact recente reutilizavel.',
      });
    }

    for (const workflow of input.workspace?.recentWorkflowRuns || []) {
      entries.push({
        id: `workflow:${workflow.workflow}:${workflow.updatedAt}`,
        label: workflow.workflow,
        kind: 'workflow',
        status: 'current',
        happenedAt: workflow.updatedAt || null,
        category: workflow.status || null,
        source: 'workspace.workflow',
        summary: workflow.primaryArtifactName ? `${workflow.status} | artifact ${workflow.primaryArtifactName}`
          : workflow.status,
      });
    }

    if (input.workspace) {
      entries.push({
        id: `workspace:${input.workspace.workspace}`,
        label: input.workspace.workspace,
        kind: 'workspace',
        status: 'current',
        happenedAt: input.workspace.recentArtifacts[0]?.createdAt || null,
        category: 'workspace',
        source: 'workspace.summary',
        summary: input.workspace.summary,
      });
    }

    const recent = entries
      .sort((left, right) => this.compareIsoDesc(left.happenedAt, right.happenedAt))
      .slice(0, 8);
    const conflicts = this.buildTimelineConflicts(input.recentMemories, input.relevantMemories);
    const latestHistoricalAt = recent
      .filter((entry) => entry.status === 'historical')
      .map((entry) => entry.happenedAt)
      .find((value) => Boolean(value))
      || null;

    return {
      recent,
      conflicts,
      latestHistoricalAt,
    };
  }

  private buildTimelineConflicts(
    recentMemories: MemoryEntry[],
    relevantMemories: MemoryEntry[],
  ): ZavorthMemoryPlaneConflict[] {
    const recentByKey = new Map<string, MemoryEntry>();
    for (const entry of recentMemories) {
      const key = String(entry.key || '').trim();
      if (!key) {
        continue;
      }

      const current = recentByKey.get(key);
      if (
        !current ||
        this.compareIsoDesc(
          this.resolveMemoryEventTimestamp(entry),
          this.resolveMemoryEventTimestamp(current),
        ) < 0
      ) {
        recentByKey.set(key, entry);
      }
    }

    const grouped = new Map<string, MemoryEntry[]>();
    for (const entry of [...recentMemories, ...relevantMemories]) {
      const key = String(entry.key || '').trim();
      if (!key) {
        continue;
      }
      const bucket = grouped.get(key) || [];
      bucket.push(entry);
      grouped.set(key, bucket);
    }

    const conflicts: ZavorthMemoryPlaneConflict[] = [];
    for (const [key, entries] of grouped.entries()) {
      const sorted = entries
        .slice()
        .sort((left, right) => this.compareIsoDesc(this.resolveMemoryEventTimestamp(left), this.resolveMemoryEventTimestamp(right)));
      const current = recentByKey.get(key) || sorted[0];
      const currentValue = String(current?.value || '').trim();
      const previous = sorted.find((entry) =>
        entry !== current
        && String(entry.value || '').trim()
        && String(entry.value || '').trim() !== currentValue);

      if (!current || !previous) {
        continue;
      }

      conflicts.push({
        key,
        category: String(current.category || previous.category || '').trim() || null,
        currentValue: String(current.value || '').trim(),
        previousValue: String(previous.value || '').trim(),
        detectedAt: current.updated_at || current.created_at || null,
        reason: 'The current fact differs from recent history recovered for the same identifier.',
      });
    }

    return conflicts.slice(0, 4);
  }

  private compareIsoDesc(left: string | null, right: string | null): number {
    const leftTime = left ? Date.parse(left) : 0;
    const rightTime = right ? Date.parse(right) : 0;
    return rightTime - leftTime;
  }

  private collectArtifactsFromSession(session: GatewaySessionSnapshot | null): SessionReplayArtifactSnapshot[] {
    const artifacts: SessionReplayArtifactSnapshot[] = [];
    const seen = new Set<string>();
    for (const task of session?.tasks || []) {
      for (const artifact of Array.isArray(task.artifacts) ? task.artifacts : []) {
        const id = String(artifact?.id || artifact?.key || artifact?.path || artifact?.name || '').trim();
        if (!id || seen.has(id)) {
          continue;
        }
        seen.add(id);
        artifacts.push({
          id,
          label: String(artifact?.name || artifact?.key || artifact?.path || 'Entrega').trim(),
          kind: String(artifact?.kind || artifact?.type || 'artifact').trim() || 'artifact',
          summary: String(artifact?.summary || artifact?.description || artifact?.path || '').trim() || null,
          path: String(artifact?.path || '').trim() || null,
          createdAt: String(artifact?.createdAt || (artifact as unknown as { created_at?: unknown })?.created_at || task.updated_at || '').trim() || null,
          sourceTaskId: task.task_id || null,
        });
      }
    }
    return artifacts;
  }

  private serializeMemoryEntry(entry: MemoryEntry): ZavorthMemoryPlaneEntry {
    return {
      key: entry.key,
      value: entry.value,
      category: entry.category,
      updatedAt: entry.updated_at || entry.created_at || null,
    };
  }

  private mergeRelevantMemories(currentRelevant: MemoryEntry[], historicalRelevant: MemoryEntry[]): MemoryEntry[] {
    const merged = [...currentRelevant, ...historicalRelevant];
    const seen = new Set<string>();

    return merged.filter((entry) => {
      const id = [
        entry.key,
        entry.value,
        entry.category,
        entry.updated_at,
        entry.archived_at || '',
      ].join('::');
      if (seen.has(id)) {
        return false;
      }
      seen.add(id);
      return true;
    });
  }

  private resolveMemoryEventTimestamp(entry: MemoryEntry): string | null {
    return entry.archived_at || entry.updated_at || entry.created_at || null;
  }

  /**
   * The workspace of the session.
   *
   * The session continuity is the context the core owns, so the workspace
   * comes from there. When the session knows none, the scope answers it: the
   * workspace is a fact of the scope, never a hint from a surface.
   */
  private async resolveWorkspace(session: GatewaySessionSnapshot | null): Promise<string | null> {
    const fromSession = String(
      session?.continuity?.focusTask?.workspace
      || session?.continuity?.currentSurfaceTask?.workspace
      || session?.continuity?.latestTelegramTask?.workspace
      || session?.continuity?.latestWebTask?.workspace
      || session?.tasks?.find((task) => Boolean(task.workspace))?.workspace
      || '',
    ).trim();
    if (fromSession) {
      return fromSession;
    }
    try {
      return await memoryScopeProvider().workspaceRoot();
    } catch {
      return null;
    }
  }

  private buildRelevantMemoryQuery(
    session: GatewaySessionSnapshot | null,
    workspace: string | null,
    queryHint?: string | null,
  ): string {
    if (queryHint && queryHint.trim()) {
      return queryHint.trim();
    }
    return [
      workspace,
      session?.replay?.headline,
      session?.replay?.operatorSummary,
      session?.continuity?.suggestedAction?.reason,
      session?.handoff?.handoffPrompt,
    ]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(' ');
  }

  /**
   * The scope ladder of the current read: the anchor first, the personal
   * profile second. The anchor is also the scope a candidate without one
   * (a knowledge-graph entity) belongs to, because it was surfaced by a read
   * anchored there.
   */
  private async resolveScopeLadder(): Promise<{ read: string[]; anchor: string }> {
    const scopes = await memoryScopeProvider().recallScopeIds();
    return { read: scopes, anchor: scopes[0] };
  }

  private async readRecentMemories(userId: string | null): Promise<MemoryEntry[]> {
    if (!userId || !this.memoryService) {
      return [];
    }

    try {
      const { read } = await this.resolveScopeLadder();
      return await this.memoryService.listAll(userId, { scopeIds: read });
    } catch (error: unknown) {logger.warn('[MemoryPlane] Failed to list memories:', error);
      return [];
    }
  }

  private async readRelevantMemories(userId: string | null, query: string): Promise<MemoryEntry[]> {
    const trimmedQuery = String(query || '').trim();
    if (!userId || !trimmedQuery) {
      this.lastRecallReceipt = null;
      return [];
    }

    if (this.recallScorer.isTrivialPrompt(trimmedQuery)) {
      this.lastRecallReceipt = this.recallScorer.createAuditReceipt(trimmedQuery, true, 0, 0);
      return [];
    }

    if (this.recallScoringMode === 'off') {
      this.lastRecallReceipt = this.recallScorer.createAuditReceipt(trimmedQuery, false, 0, 0);
      return [];
    }

    const candidates: MemoryCandidate[] = [];
    const { read: scopeIds, anchor: anchorScopeId } = await this.resolveScopeLadder();

    if (this.memoryService) {
      try {
        const memoryItems = await this.memoryService.listRelevant(userId, trimmedQuery, 10, {
          scopeIds,
        });
        for (const item of memoryItems) {
          candidates.push({
            id: item.id,
            key: item.key,
            value: item.value,
            category: item.category || 'vector',
            source: 'vector',
            relevanceScore: 0.85,
            createdAt: item.created_at || null,
            updatedAt: item.updated_at || null,
            scopeId: item.scope_id || anchorScopeId,
          });
        }
      } catch (error: unknown) {
        logger.warn('[MemoryPlane] Failed to list relevant memories:', error);
      }
    }

    if (this.knowledgeGraphMemory) {
      try {
        const graphMatches = this.knowledgeGraphMemory.hybridSearch(trimmedQuery, { maxEntities: 5 });
        const supersededIds = new Set<string>();
        if (typeof this.knowledgeGraphMemory.listReconciliationReceipts === 'function') {
          const receipts = this.knowledgeGraphMemory.listReconciliationReceipts() || [];
          for (const receipt of receipts) {
            if (receipt.oldEntityId) {
              supersededIds.add(receipt.oldEntityId);
            }
          }
        }

        for (const match of graphMatches.entities) {
          const isSuperseded = supersededIds.has(match.entityId);
          candidates.push({
            id: match.entityId,
            key: `kg:${match.label}`,
            value: `[${match.type.toUpperCase()}] ${match.label} (${match.tier})`,
            category: 'knowledge_graph',
            source: 'knowledge_graph',
            relevanceScore: match.confidence ?? 0.75,
            createdAt: match.createdAt || this.now().toISOString(),
            contradicted: isSuperseded,
            entityId: match.entityId,
            scopeId: anchorScopeId,
          });
        }
      } catch (error: unknown) {
        logger.warn('[MemoryPlane] Failed to search knowledge graph:', error);
      }
    }

    if (candidates.length === 0) {
      this.lastRecallReceipt = this.recallScorer.createAuditReceipt(trimmedQuery, false, 0, 0);
      return [];
    }

    if (!this.enableRecallScorer) {
      const sorted = [...candidates].sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0));
      const top = sorted.slice(0, 5);
      const ledger = this.trustLedger;
      if (ledger) {
        await withLedgerBatch(ledger, async () => {
          for (const item of top) {
            await ledger.recordRecall(item.key, trimmedQuery);
          }
        });
      }
      this.lastRecallReceipt = this.recallScorer.createAuditReceipt(trimmedQuery, false, candidates.length, top.length);
      let syntheticId = 1;
      return top.map((c) => ({
        id: typeof c.id === 'number' ? c.id : syntheticId++,
        user_id: userId,
        key: c.key,
        value: c.value,
        category: c.category || 'general',
        created_at: c.createdAt || this.now().toISOString(),
        updated_at: c.updatedAt || this.now().toISOString(),
        scope_id: c.scopeId || anchorScopeId,
        scope_identity: c.scopeId || anchorScopeId,
        scope_label: c.scopeId || anchorScopeId,
        // A recall candidate is served as durable context: the layer says how
        // long the fact lives, and the served fact outlives the turn.
        layer: 'persistent',
        recall_count: 0,
      }));
    }

    try {
      const scored = await this.recallScorer.scoreCandidatesAsync(candidates, trimmedQuery, 5);
      const ledger = this.trustLedger;
      if (ledger) {
        await withLedgerBatch(ledger, async () => {
          for (const res of scored) {
            await ledger.recordRecall(res.candidate.key, trimmedQuery);
          }
        });
      }
      const lineages = scored.map((res) => res.lineage).filter((l): l is RecallCausalLineage => Boolean(l));
      const causalTrace: RecallCausalTrace | undefined =
        lineages.length > 0
          ? {
              traceId: `trace_${crypto.randomBytes(8).toString('hex')}`,
              query: trimmedQuery,
              totalCandidatesEvaluated: candidates.length,
              recalledCount: scored.length,
              lineage: lineages,
              timestamp: this.now().toISOString(),
            }
          : undefined;
      this.lastRecallCausalTrace = causalTrace || null;
      this.lastRecallReceipt = this.recallScorer.createAuditReceipt(
        trimmedQuery,
        false,
        candidates.length,
        scored.length,
        causalTrace,
      );

      let syntheticId = 1;
      return scored.map((res) => ({
        id: typeof res.candidate.id === 'number' ? res.candidate.id : syntheticId++,
        user_id: userId,
        key: res.candidate.key,
        value: res.candidate.value,
        category: res.candidate.category || 'general',
        created_at: res.candidate.createdAt || this.now().toISOString(),
        updated_at: res.candidate.updatedAt || this.now().toISOString(),
        scope_id: res.candidate.scopeId || anchorScopeId,
        scope_identity: res.candidate.scopeId || anchorScopeId,
        scope_label: res.candidate.scopeId || anchorScopeId,
        // A recall candidate is served as durable context: the layer says how
        // long the fact lives, and the served fact outlives the turn.
        layer: 'persistent',
        recall_count: 0,
      }));
    } catch (error: unknown) {
      logger.warn('[MemoryPlane] Failed to score candidates via MemoryRecallScorer:', error);
      const fallback = candidates.slice(0, 5);
      this.lastRecallReceipt = this.recallScorer.createAuditReceipt(trimmedQuery, false, candidates.length, fallback.length);
      let fallbackId = 1;
      return fallback.map((c) => ({
        id: typeof c.id === 'number' ? c.id : fallbackId++,
        user_id: userId,
        key: c.key,
        value: c.value,
        category: c.category || 'general',
        created_at: c.createdAt || this.now().toISOString(),
        updated_at: c.updatedAt || this.now().toISOString(),
        scope_id: c.scopeId || anchorScopeId,
        scope_identity: c.scopeId || anchorScopeId,
        scope_label: c.scopeId || anchorScopeId,
        // A recall candidate is served as durable context: the layer says how
        // long the fact lives, and the served fact outlives the turn.
        layer: 'persistent',
        recall_count: 0,
      }));
    }
  }

  private async readHistoricalRelevantMemories(userId: string | null, query: string): Promise<MemoryEntry[]> {
    if (!userId || !this.memoryService || !String(query || '').trim() || !this.memoryService.listHistoricalRelevant) {
      return [];
    }

    try {
      const { read } = await this.resolveScopeLadder();
      return await this.memoryService.listHistoricalRelevant(userId, read, query, 5);
    } catch (error: unknown) {logger.warn('[MemoryPlane] Failed to list historical memories:', error);
      return [];
    }
  }

  private async readWorkspaceMemory(workspace: string | null, userId: string | null): Promise<WorkspaceOperationalMemory | null> {
    if (!workspace || !this.workspaceOperationalMemory) {
      return null;
    }

    try {
      return await this.workspaceOperationalMemory.getMemory(workspace, userId || undefined);
    } catch (error: unknown) {logger.warn('[MemoryPlane] Failed to read workspace memory:', error);
      return null;
    }
  }
}
