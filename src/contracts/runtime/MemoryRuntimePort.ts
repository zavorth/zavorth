/**
 * MemoryRuntimePort
 *
 * Structural mirrors and lazy accessors for the runtime collaborators the
 * guarded memory domain tier (src/domain/domain/memory/**\/application) needs: the
 * memory store, the background write worker, the hybrid recall engine, the
 * provenance store, the governance metrics ledger, the intra-turn compactor
 * and the workflow run lister. The concrete implementations stay in their
 * original roots; `src/infrastructure/domain/memory/MemoryRuntimePortBinding.ts`
 * asserts assignability at compile time so the mirrors cannot drift.
 */

import type { ChatMessage } from '../../domain/providers/infrastructure/adapters/LLMAdapterContract.js';
import type {
  HybridMemoryRecallInput,
  HybridMemoryRecallResult,
  HybridMemoryRecallSource,
} from '../memory/HybridMemoryContract.js';
import type {
  AgentMemoryRecord,
  AgentMemoryWriteInput,
} from './AgentRuntimeGovernanceContract.js';
import type { WorkflowRunSnapshot } from '../workflow/WorkflowRunTypesContract.js';
import type { MemoryCitation } from '../../domain/memory/domain/MemoryCitation.js';

/** Raised when a lazily reached runtime module cannot be loaded. */
export class MemoryRuntimePortUnavailableError extends Error {
  public constructor(target: string) {
    super(`Memory runtime port unavailable: ${target} could not be loaded in this process.`);
    this.name = 'MemoryRuntimePortUnavailableError';
  }
}

// ---------------------------------------------------------------------------
// Mirrors (exact shapes of the concrete declarations)
// ---------------------------------------------------------------------------

export type MemoryEntryMirror = {
  id: number;
  user_id: string;
  key: string;
  value: string;
  category: string;
  embedding?: string | null;
  created_at: string;
  updated_at: string;
  archived_at?: string | null;
  event_type?: string | null;
  /** soft delete timestamp (ISO); null/empty = active */
  deleted_at?: string | null;
  /** JSON metadata blob. */
  metadata_json?: string | null;
  /** Scope this memory belongs to. Never null. */
  scope_id: string;
  /** Identity the scope was resolved from. */
  scope_identity: string;
  /** Display label of the scope. */
  scope_label: string;
};

export type MemoryRememberOptionsMirror = {
  metadata?: Record<string, unknown> | null;
  /** Scope the memory belongs to. Required. */
  scopeId: string;
  /** Identity the scope was resolved from. */
  scopeIdentity?: string | null;
  /** Display label of the scope. */
  scopeLabel?: string | null;
  /** The provenance evidence that justifies the memory. Required. */
  citation: MemoryCitation;
};

export type MemoryListOptionsMirror = {
  includeDeleted?: boolean;
  category?: string | string[] | null;
  limit?: number;
  /** Scopes the read may touch, most specific first. Required and never empty. */
  scopeIds: string[];
};

export type MemoryMetadataMirror = {
  /** Primary category (also used by local MemoryService). */
  category?: string;
  /** Stable key within a user scope. */
  key?: string;
  /** Origin surface / extractor (agent, user, mem0, …). */
  source?: string;
  /** Free tags for filter matching (any-of). */
  tags?: string[];
  [key: string]: unknown;
};

export type MemoryWriteRequestMirror = {
  userId: string;
  content: string;
  options: {
    metadata?: MemoryMetadataMirror;
    /** Explicit key; defaults from metadata.key or generated. */
    key?: string;
    /** Optional stable id when the backend supports client ids. */
    id?: string;
    /** Scope the memory belongs to. Required. */
    scopeId: string;
    /** Identity the scope was resolved from. */
    scopeIdentity?: string | null;
    /** Display label of the scope. */
    scopeLabel?: string | null;
    /** The provenance evidence that justifies the memory. Required. */
    citation: MemoryCitation;
  };
};

export type MemoryWriteOutcomeStatusMirror = 'completed' | 'failed' | 'timeout' | 'abandoned';

export type MemoryRecordMirror = {
  id: string;
  userId: string;
  content: string;
  metadata: MemoryMetadataMirror;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  /** Scope this record belongs to. */
  scopeId: string;
};

export type MemoryWriteOutcomeMirror = {
  status: MemoryWriteOutcomeStatusMirror;
  record: MemoryRecordMirror | null;
  durationMs: number;
  error: string | null;
};

export type MemoryWriteDrainReportMirror = {
  completed: number;
  failed: number;
  timedOut: number;
  abandoned: number;
};

// ---------------------------------------------------------------------------
// Structural ports
// ---------------------------------------------------------------------------

export interface MemoryStorePort {
  remember(
    userId: string,
    key: string,
    value: string,
    category?: string,
    options?: MemoryRememberOptionsMirror,
  ): Promise<void>;
  listRelevant(
    userId: string,
    query: string,
    limit?: number,
    options?: MemoryListOptionsMirror,
  ): Promise<MemoryEntryMirror[]>;
  /**
   * Counts one more use of a fact, and dates it.
   *
   * The date is what lets the plane ask "how long has this fact been unused"
   * before it demotes one. A store that does not answer leaves the question
   * open, and a fact is never demoted on an unanswered question.
   */
  bumpRecallCount?(userId: string, key: string, scopeIds: readonly string[]): Promise<unknown>;
}

export interface MemoryWriteWorkerPort {
  readonly backendName: string;
  enqueue(request: MemoryWriteRequestMirror): Promise<MemoryWriteOutcomeMirror>;
  drain(drainWindowMs?: number): Promise<MemoryWriteDrainReportMirror>;
}

export interface HybridMemoryRecallPort {
  previewRecall(input: HybridMemoryRecallInput): Promise<HybridMemoryRecallResult>;
  mergeSources(sources: HybridMemoryRecallSource[]): HybridMemoryRecallSource[];
  composeContext(sources: HybridMemoryRecallSource[], tokenBudget: number): string;
}

export interface ProvenanceWritePort {
  write(input: AgentMemoryWriteInput): AgentMemoryRecord;
}

export interface GovernanceMetricsLedgerPort {
  recordCondenser(input: { charsBefore: number; charsAfter: number }): void;
}

export interface WorkflowRunListerPort {
  listRuns(input: {
    workspace?: string | null;
    limit?: number;
    statuses?: WorkflowRunSnapshot['status'][];
  }): WorkflowRunSnapshot[];
}

// ---------------------------------------------------------------------------
// Lazy accessors (the contract keeps no static dependency on the roots)
// ---------------------------------------------------------------------------

type GovernanceMetricsModule = { sharedGovernanceMetrics: () => GovernanceMetricsLedgerPort };
let cachedGovernanceMetricsModule: GovernanceMetricsModule | null = null;

/** Reads the shared governance metrics ledger through the port. */
export function readSharedGovernanceMetrics(): GovernanceMetricsLedgerPort {
  return loadGovernanceMetricsModule().sharedGovernanceMetrics();
}

function loadGovernanceMetricsModule(): GovernanceMetricsModule {
  if (cachedGovernanceMetricsModule) {
    return cachedGovernanceMetricsModule;
  }
  cachedGovernanceMetricsModule = lazyRequire(
    '../../domain/observability/governanceMetrics.js',
    'governanceMetrics',
  ) as GovernanceMetricsModule;
  return cachedGovernanceMetricsModule;
}

type IntraTurnCompactorModule = {
  IntraTurnCompactor: {
    compact: (
      messages: ChatMessage[],
      options?: { maxBudgetTokens?: number; preservedRecentTurns?: number },
    ) => { compactedMessages: ChatMessage[]; metrics: { clearedToolOutputs: number } };
  };
};
let cachedIntraTurnCompactorModule: IntraTurnCompactorModule | null = null;

/** Compacts a message list through the intra-turn compactor. */
export function compactIntraTurnMessages(
  messages: ChatMessage[],
  options?: { maxBudgetTokens?: number; preservedRecentTurns?: number },
): { compactedMessages: ChatMessage[]; metrics: { clearedToolOutputs: number } } {
  const module = loadIntraTurnCompactorModule();
  return module.IntraTurnCompactor.compact(messages, options ?? {});
}

function loadIntraTurnCompactorModule(): IntraTurnCompactorModule {
  if (cachedIntraTurnCompactorModule) {
    return cachedIntraTurnCompactorModule;
  }
  cachedIntraTurnCompactorModule = lazyRequire(
    '../../domain/execution/infrastructure/agent/flows/IntraTurnCompactor.js',
    'IntraTurnCompactor',
  ) as IntraTurnCompactorModule;
  return cachedIntraTurnCompactorModule;
}

type WorkflowRunServiceModule = { WorkflowRunService: new () => WorkflowRunListerPort };

/** Creates the workflow run lister used by the operational memory service. */
export function createWorkflowRunLister(): WorkflowRunListerPort {
  const module = lazyRequire(
    '../../domain/execution/application/WorkflowRunService.js',
    'WorkflowRunService',
  ) as WorkflowRunServiceModule;
  return new module.WorkflowRunService();
}

function lazyRequire(specifier: string, target: string): NodeRequireResult {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new MemoryRuntimePortUnavailableError(target);
  }
  return dynamicRequire(specifier);
}

type NodeRequireResult = unknown;
