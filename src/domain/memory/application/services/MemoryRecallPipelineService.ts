import { createHash } from 'node:crypto';
import type {
  HybridMemoryRecallSource,
} from '../../../../contracts/HybridMemoryContract.js';
import type { HybridMemoryRecallPort, ProvenanceWritePort } from '../../../../contracts/runtime/MemoryRuntimePort.js';
import { canActorWriteLearning } from '../../../../contracts/domain/security/LearningWriteAuthContract.js';
import type { GraphTraversalEngine } from '../../../../domain/memory/graph/GraphTraversalEngine.js';
import type { GraphNode } from '../../../../domain/memory/graph/types.js';
import { MemoryRecallScorer } from '../scoring/MemoryRecallScorer.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export const MEMORY_RECALL_PIPELINE_CONTRACT_VERSION = 'memory-recall-pipeline/1' as const;

export interface MemoryRecallPipelineInput {
  readonly query: string;
  readonly sessionId?: string | null;
  readonly userId?: string | null;
  readonly platform?: string | null;
  readonly chatId?: string | null;
  readonly workspaceHint?: string | null;
  /** Provenance workspace scope for the optional gated write-back. */
  readonly workspaceId?: string | null;
  /** Surface used by the learning write gate. */
  readonly surface?: string | null;
  /** Actor role proven by the surface that owns the pipeline input; absent denies the write-back. */
  readonly actorRole?: string | null;
  readonly limit?: number;
  /** Persist the recall summary as a provenance-tracked memory (write-gated). */
  readonly persist?: boolean;
}

/**
 * Summarization port. Production wires the configured auxiliary LLM runtime;
 * tests wire deterministic fakes. Never a hardcoded provider.
 */
export interface MemoryRecallSummarizer {
  summarize(input: { query: string; context: string }): Promise<string | null>;
}

export type MemoryRecallProvenanceReason =
  | 'not-requested'
  | 'learning-write-denied'
  | 'no-store'
  | 'no-content'
  | 'store-error'
  | 'stored';

export interface MemoryRecallProvenance {
  readonly requested: boolean;
  readonly written: boolean;
  readonly memoryId: string | null;
  readonly reason: MemoryRecallProvenanceReason;
}

export interface MemoryRecallPipelineReceipt {
  readonly ok: true;
  readonly contractVersion: typeof MEMORY_RECALL_PIPELINE_CONTRACT_VERSION;
  readonly generatedAt: string;
  readonly query: string;
  readonly sessionId: string;
  readonly sources: HybridMemoryRecallSource[];
  readonly context: string;
  readonly summary: string | null;
  readonly warnings: string[];
  readonly provenance: MemoryRecallProvenance;
}

export interface MemoryRecallPipelineRuntime {
  readonly now?: () => Date;
  readonly hybridMemory: HybridMemoryRecallPort;
  readonly graphTraversal?: Pick<GraphTraversalEngine, 'search'> | null;
  readonly summarizer?: MemoryRecallSummarizer | null;
  readonly provenanceStore?: ProvenanceWritePort | null;
  readonly writeAuth?: typeof canActorWriteLearning;
}

/**
 * Hybrid recall orchestrator: FTS + vector + ledger recall (via HybridMemoryService)
 * joined with knowledge-graph traversal, optional LLM summarization, and an
 * optional provenance-tracked write-back that is gated by the learning write auth.
 */
export class MemoryRecallPipelineService {
  private readonly now: () => Date;
  private readonly hybridMemory: MemoryRecallPipelineRuntime['hybridMemory'];
  private readonly graphTraversal: Pick<GraphTraversalEngine, 'search'> | null;
  private readonly summarizer: MemoryRecallSummarizer | null;
  private readonly provenanceStore: ProvenanceWritePort | null;
  private readonly writeAuth: typeof canActorWriteLearning;

  constructor(runtime: MemoryRecallPipelineRuntime) {
    this.now = runtime.now || (() => new Date());
    this.hybridMemory = runtime.hybridMemory;
    this.graphTraversal = runtime.graphTraversal || null;
    this.summarizer = runtime.summarizer || null;
    this.provenanceStore = runtime.provenanceStore || null;
    this.writeAuth = runtime.writeAuth || canActorWriteLearning;
  }

  public async recall(input: MemoryRecallPipelineInput): Promise<MemoryRecallPipelineReceipt> {
    const warnings: string[] = [];
    const hybrid = await this.hybridMemory.previewRecall({
      query: input.query,
      sessionId: String(input.sessionId || 'default'),
      userId: input.userId,
      platform: input.platform,
      chatId: input.chatId,
      workspaceHint: input.workspaceHint,
      limit: input.limit,
    });
    warnings.push(...hybrid.warnings);

    const graphSources = this.collectGraphSources(input.query, warnings);
    const topK = hybrid.budget.topK;
    const sources = this.hybridMemory
      .mergeSources([...hybrid.sources, ...graphSources])
      .slice(0, topK);
    const context = this.hybridMemory.composeContext(sources, hybrid.budget.contextTokenBudget);
    const summary = await this.collectSummary(input.query, context, warnings);
    const provenance = this.persistIfRequested(input, {
      sources,
      context,
      summary,
    }, warnings);

    return {
      ok: true,
      contractVersion: MEMORY_RECALL_PIPELINE_CONTRACT_VERSION,
      generatedAt: this.now().toISOString(),
      query: input.query,
      sessionId: hybrid.sessionId,
      sources,
      context,
      summary,
      warnings,
      provenance,
    };
  }

  private collectGraphSources(query: string, warnings: string[]): HybridMemoryRecallSource[] {
    if (!this.graphTraversal) {
      return [];
    }
    try {
      const subgraph = this.graphTraversal.search({ keyword: query });
      return subgraph.nodes.map((node) => this.fromGraphNode(node));
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const message = error instanceof Error ? err.message : 'unknown error';
      warnings.push(`Knowledge graph unavailable: ${message}.`);
      return [];
    }
  }

  private fromGraphNode(node: GraphNode): HybridMemoryRecallSource {
    const nowMs = this.now().getTime();
    const decay = MemoryRecallScorer.calculateTemporalDecay(
      node.updatedAt || node.createdAt,
      MemoryRecallScorer.DEFAULT_HALF_LIFE_DAYS,
      nowMs,
    );
    // Continuous composite score preserving continuous resolution [0, 1] without blind clamping:
    const normalizedWeight = 1 / (1 + Math.exp(-((node.weight ?? 1) - 1)));
    const continuousScore = Math.round(normalizedWeight * decay * 10000) / 10000;

    return {
      id: `graph:${node.id}`,
      type: 'recall',
      kind: 'memory',
      label: node.label,
      summary: node.description?.trim() || node.label,
      source: 'KnowledgeGraphStore',
      score: continuousScore,
      reason: `Recalled from the knowledge graph as ${node.category}.`,
      lastValidatedAt: node.updatedAt || null,
      metadata: {
        nodeId: node.id,
        category: node.category,
        weight: node.weight,
        temporalDecayMultiplier: Math.round(decay * 10000) / 10000,
      },
    };
  }

  private async collectSummary(
    query: string,
    context: string,
    warnings: string[],
  ): Promise<string | null> {
    if (!this.summarizer || !context.trim()) {
      return null;
    }
    try {
      return await this.summarizer.summarize({ query, context });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const message = error instanceof Error ? err.message : 'unknown error';
      warnings.push(`Recall summarization failed: ${message}.`);
      return null;
    }
  }

  private persistIfRequested(
    input: MemoryRecallPipelineInput,
    recalled: { sources: HybridMemoryRecallSource[]; context: string; summary: string | null },
    warnings: string[],
  ): MemoryRecallProvenance {
    if (input.persist !== true) {
      return { requested: false, written: false, memoryId: null, reason: 'not-requested' };
    }
    const authorized = this.writeAuth({
      surface: input.surface,
      userId: input.userId,
      chatId: input.chatId,
      actorRole: input.actorRole,
    });
    if (!authorized) {
      return { requested: true, written: false, memoryId: null, reason: 'learning-write-denied' };
    }
    if (!this.provenanceStore) {
      return { requested: true, written: false, memoryId: null, reason: 'no-store' };
    }
    const text = (recalled.summary || recalled.context || '').trim();
    if (!text || recalled.sources.length === 0) {
      return { requested: true, written: false, memoryId: null, reason: 'no-content' };
    }
    const sessionId = String(input.sessionId || 'unknown');
    const memoryId = `memory-recall-${createHash('sha256')
      .update(`${input.query}:${sessionId}`)
      .digest('hex')
      .slice(0, 32)}`;
    try {
      this.provenanceStore.write({
        workspaceId: String(input.workspaceId || 'default'),
        memoryId,
        kind: 'inference',
        text: text.slice(0, 16_384),
        confidence: 0.7,
        source: {
          runtimeId: 'memory-recall-pipeline',
          sessionId,
          eventIds: recalled.sources.slice(0, 10).map((source) => source.id),
          references: recalled.sources.slice(0, 10).map((source) => source.source || 'hybrid-memory'),
        },
        expiresAt: null,
      });
      return { requested: true, written: true, memoryId, reason: 'stored' };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const message = error instanceof Error ? err.message : 'unknown error';
      warnings.push(`Provenance memory write failed: ${message}.`);
      return { requested: true, written: false, memoryId: null, reason: 'store-error' };
    }
  }
}
