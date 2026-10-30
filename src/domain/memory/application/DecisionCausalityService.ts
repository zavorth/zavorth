import path from 'node:path';
import type {
  GraphEdge,
} from '../infrastructure/graph/types.js';
import { KnowledgeGraphStore } from '../infrastructure/graph/KnowledgeGraphStore.js';
import { GraphTraversalEngine } from '../infrastructure/graph/GraphTraversalEngine.js';
import { CausalNoticeStore, type StoredCausalNotice } from './CausalNoticeStore.js';
import {
  CAUSALITY_DEFAULTS,
  causalityIsInert,
  loadCausalitySettings,
  type CausalitySettings,
} from '../../../shared/config/causalityGate.js';

export interface DecisionRecordInput {
  readonly planId: string;
  readonly premise: string;
  readonly intent: string;
  readonly artifacts: readonly string[];
  readonly riskLevel: 'low' | 'medium' | 'high';
  readonly sessionId?: string | null;
}

export interface PremiseInvalidationInput {
  readonly premiseLabel: string;
  readonly invalidatedBy: string;
  readonly reason?: string;
}

export interface DecisionCausalityRuntime {
  readonly settings?: CausalitySettings;
  readonly workspaceRoot?: string;
  readonly graphStore?: KnowledgeGraphStore | null;
  readonly traversal?: Pick<GraphTraversalEngine, 'recordInvalidation' | 'getNeighborhood'> | null;
  readonly noticeStore?: CausalNoticeStore | null;
  readonly now?: () => Date;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'unnamed';
}

/**
 * Decision causality timeline.
 *
 * Records "decided X because we assumed Y, producing Z" into the knowledge
 * graph, and when a premise is invalidated anywhere, walks the graph to find
 * the decisions and artifacts that depended on it. Notices are opt-in: with
 * notifications disabled the timeline is recorded but stays silent.
 */
export class DecisionCausalityService {
  private readonly settings: CausalitySettings;
  private readonly workspaceRoot: string;
  private readonly graphStore: KnowledgeGraphStore | null;
  private readonly traversal: Pick<GraphTraversalEngine, 'recordInvalidation' | 'getNeighborhood'> | null;
  private readonly noticeStore: CausalNoticeStore | null;
  private readonly now: () => Date;

  constructor(runtime: DecisionCausalityRuntime = {}) {
    this.settings = runtime.settings ?? loadCausalitySettings();
    this.workspaceRoot = runtime.workspaceRoot || process.cwd();
    const canonicalStore = runtime.graphStore
      ?? new KnowledgeGraphStore(path.join(this.workspaceRoot, '.zavorth', 'memory'));
    this.graphStore = canonicalStore;
    this.traversal = runtime.traversal ?? new GraphTraversalEngine(canonicalStore);
    this.noticeStore = runtime.noticeStore ?? new CausalNoticeStore({
      statePath: path.join(this.workspaceRoot, 'data', 'causal-notices.json'),
      now: runtime.now,
    });
    this.now = runtime.now ?? (() => new Date());
  }

  public describeState(): {
    readonly inert: boolean;
    readonly settings: CausalitySettings;
    readonly graphWired: boolean;
    readonly pendingNotices: number;
  } {
    return {
      inert: causalityIsInert(this.settings),
      settings: this.settings,
      graphWired: this.graphStore !== null && this.traversal !== null,
      pendingNotices: this.noticeStore
        ? this.noticeStore.pending(this.settings.noticeTtlHours, this.settings.maxNotices).length
        : 0,
    };
  }

  /**
   * Records a decision with its premise and artifacts. Idempotent by plan id.
   */
  public recordDecision(input: DecisionRecordInput): { recorded: boolean; reason: string; premiseId: string } {
    const premiseId = `premise:${slugify(input.premise)}`;
    if (!this.settings.recordEnabled) {
      return { recorded: false, reason: 'decision recording disabled', premiseId };
    }
    if (!this.graphStore) {
      return { recorded: false, reason: 'knowledge graph store not wired', premiseId };
    }
    const riskRank = { low: 0, medium: 1, high: 2 }[input.riskLevel];
    const minRank = { low: 0, medium: 1, high: 2 }[this.settings.minRiskLevel];
    if (riskRank < minRank) {
      return { recorded: false, reason: `risk ${input.riskLevel} below the recording floor`, premiseId };
    }
    if (input.artifacts.length === 0) {
      return { recorded: false, reason: 'decision touched no artifact', premiseId };
    }

    const now = this.now().toISOString();
    this.graphStore.upsertNode(premiseId, input.premise, 'premise', {
      kind: 'decision-premise',
    }, input.premise);
    this.graphStore.upsertNode(`decision:plan:${slugify(input.planId)}`, `Decision for plan ${input.planId}`, 'decision', {
      planId: input.planId,
      intent: input.intent,
      artifacts: input.artifacts.join(','),
      riskLevel: input.riskLevel,
      recordedAt: now,
    }, input.intent);
    this.graphStore.upsertEdge(
      `decision:plan:${slugify(input.planId)}`,
      premiseId,
      'derived_from',
      { source: 'DecisionCausalityService', recordedAt: now },
    );
    return { recorded: true, reason: 'decision recorded on the causal timeline', premiseId };
  }

  /**
   * Called when a premise is invalidated anywhere. Marks the invalidation in
   * the graph, walks the decisions derived from it and queues a notice.
   */
  public onPremiseInvalidated(input: PremiseInvalidationInput): {
    readonly impactedDecisions: readonly string[];
    readonly artifacts: readonly string[];
    readonly noticeQueued: boolean;
  } {
    const empty = { impactedDecisions: [], artifacts: [], noticeQueued: false };
    if (!this.settings.notifyEnabled || !this.traversal || !this.graphStore) {
      return empty;
    }

    const premiseId = `premise:${slugify(input.premiseLabel)}`;
    const premiseNode = this.graphStore.getNode(premiseId);
    if (!premiseNode) {
      return empty;
    }

    const chain = this.traversal.getNeighborhood(premiseId, 2);
    const derivedDecisions = chain.edges
      .filter((edge: GraphEdge) => edge.targetId === premiseId && edge.relation === 'derived_from')
      .map((edge: GraphEdge) => edge.sourceId);
    const impacted: string[] = [];
    const artifacts: string[] = [];
    for (const decisionId of derivedDecisions) {
      const node = this.graphStore.getNode(decisionId);
      if (!node) continue;
      impacted.push(node.label);
      const recorded = typeof node.properties.artifacts === 'string' ? node.properties.artifacts : '';
      for (const artifact of recorded.split(',').filter(Boolean)) artifacts.push(artifact);
    }
    if (impacted.length === 0) {
      return empty;
    }

    this.traversal.recordInvalidation(`premise:${slugify(input.invalidatedBy)}`, premiseId, input.reason);
    const notice: StoredCausalNotice = {
      id: `causal:${premiseId}`,
      premiseId,
      premiseLabel: input.premiseLabel,
      invalidatedBy: input.invalidatedBy,
      reason: input.reason ?? 'the premise no longer holds',
      decisions: impacted,
      artifacts: [...new Set(artifacts)],
      sessionId: null,
      firstSeenAt: this.now().toISOString(),
      lastSeenAt: this.now().toISOString(),
      occurrences: 1,
    };
    this.noticeStore?.record([notice], this.settings.maxNotices);
    return { impactedDecisions: impacted, artifacts: [...new Set(artifacts)], noticeQueued: true };
  }

  /**
   * Next-turn guidance: null while notifications are disabled or nothing is
   * queued; the agent never invents a refactor it cannot justify.
   */
  public describePendingNotices(sessionId?: string | null): string | null {
    if (!this.settings.notifyEnabled || !this.noticeStore) return null;
    const pending = this.noticeStore.pending(this.settings.noticeTtlHours, this.settings.maxNotices)
      .filter((notice) => !sessionId || !notice.sessionId || notice.sessionId === sessionId);
    if (pending.length === 0) return null;
    const lines = pending.map((notice, index) =>
      `${index + 1}. Premise "${notice.premiseLabel}" was invalidated by ${notice.invalidatedBy} ` +
      `(${notice.reason}). Decisions that depend on it: ${notice.decisions.join('; ')}. ` +
      `Artifacts: ${notice.artifacts.join(', ')}. Offer to review them before continuing.`);
    return [
      'Causal timeline: invalidated premises with dependent decisions (suggest a review, never refactor silently):',
      ...lines,
    ].join('\n');
  }
}
