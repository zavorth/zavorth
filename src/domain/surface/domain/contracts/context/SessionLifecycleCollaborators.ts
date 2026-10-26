/**
 * Consumer-owned collaborator ports for the session lifecycle services.
 *
 * The continuity, replay and handoff application services orchestrate
 * identity, tenant, lifecycle-link and workspace-continuity data through
 * these seams; the concrete services stay in their legacy roots until their
 * owning drains land, bound by infrastructure adapters.
 */
import type { Task } from '../../../../../contracts/core/TaskContract.js';
import type { MessageChannel } from '../../../../../contracts/core/PlatformContract.js';
import type {
  ExecutionLifecycleRecord,
  ZavorthExecutionLifecycleStatus,
} from '../../../../../contracts/runtime/ExecutionLifecycleContract.js';
import type { TenantContext } from './TenantContext.js';
import type { WorkspaceContinuityContext } from './WorkspaceContinuity.js';

/** Execution lifecycle correlation link row attached to session tasks. */
export type ExecutionLifecycleContextLink = {
  traceId: string | null;
  runId: string | null;
  sessionId: string | null;
  approvalId: string | null;
  artifactId: string | null;
  workflowRunId: string | null;
  latestStatus: ZavorthExecutionLifecycleStatus | null;
  latestSummary: string | null;
  parentId: string | null;
  source: string | null;
  surface: string | null;
  lifecycle: ExecutionLifecycleRecord[];
};

export type LifecycleLinkContextInput = {
  traceId?: string | null;
  runId?: string | null;
  sessionId?: string | null;
  approvalId?: string | null;
  artifactId?: string | null;
  surface?: string | null;
  source?: string | null;
  parentId?: string | null;
};

export type ReplayLifecycleStepInput = {
  id?: string | null;
  kind?: string | null;
  label?: string | null;
  detail?: string | null;
  status?: string | null;
  source?: string | null;
  targetId?: string | null;
};

export interface SurfaceIdentityResolver {
  resolveRuntimeUserId(input: {
    source: MessageChannel | string;
    sourceUserId: string;
    fallbackRuntimeUserId?: string | null;
  }): string;
  listLinkedSurfaces(principalId: string): Array<{ source: string; sourceUserId: string; linkedAt: string }>;
  listPrincipalUserIds(principalId: string): string[];
}

export interface TenantContextResolver {
  resolveFromSession(input: {
    platform?: MessageChannel | string | null;
    chatId?: string | null;
    userId?: string | null;
    sessionId?: string | null;
    composerPayload?: Record<string, unknown> | null;
    publicServerMode?: boolean | null;
  }): TenantContext | null;
  shouldIsolateByTenant(context: TenantContext | null | undefined): boolean;
  matchesTaskTenant(task: Task | null | undefined, tenantContext: TenantContext | null | undefined): boolean;
}

export interface ExecutionLifecycleLinkBuilder {
  buildTaskContextLink(task: Record<string, unknown> | null | undefined): ExecutionLifecycleContextLink | null;
  buildWorkflowContextLink(run: Record<string, unknown> | null | undefined): ExecutionLifecycleContextLink | null;
  buildReplayLifecycle(
    steps: ReplayLifecycleStepInput[],
    context?: LifecycleLinkContextInput,
  ): ExecutionLifecycleRecord[];
}

export interface WorkspaceContinuityComposer {
  hasWorkspaceContinuitySignals(task: Task | null | undefined): boolean;
  buildWorkspaceContinuityContext(
    task: Task | null | undefined,
    sourceHint?: string | null,
  ): WorkspaceContinuityContext | null;
}
