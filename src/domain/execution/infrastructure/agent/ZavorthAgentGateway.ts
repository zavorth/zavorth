import {
  ZavorthAgentGatewayChannelMesh,
  type ChannelMeshBridgeOptions,
  type ChannelMeshBridgeSubscription,
  type ChannelMeshEventBusLike,
  type ChannelMeshGatewayEventHandler,
  type ChannelMeshPresenterTarget,
  type ChannelMeshReplyTarget,
} from './ZavorthAgentGatewayChannelMesh.js';
import {
  ZavorthAgentGatewayWorkflowWorker,
  type WorkflowRunCancellationResult,
  type ZavorthAgentGatewayProcessQueueOptions,
} from './ZavorthAgentGatewayWorkflowWorker.js';
export type {
  ChannelMeshBridgeOptions,
  ChannelMeshBridgeSubscription,
  ChannelMeshEventBusLike,
  ChannelMeshGatewayEventHandler,
  ZavorthAgentGatewayProcessQueueOptions,
};
import {
  AgentRunService,
  type AgentRunExecutionOptions,
  type AgentRunServiceRuntime,
  type AgentRunSteeringInput,
} from './AgentRunService.js';
import { MemoryAgentRunStore, type AgentRunStore } from './flows/AgentRunStore.js';
import { combineAgentRunAbortSignals } from './flows/AgentRunExecutionAuthority.js';
import {
  queryUniversalAgentRuns,
  type UniversalAgentRunObservatoryQuery,
  type UniversalAgentRunObservatorySnapshot,
} from './flows/RunObservatory.js';
import {
  UniversalApprovalIntentResolver,
  type UniversalApprovalIntentChannel,
  type UniversalApprovalIntentDecisionResult,
  type UniversalApprovalIntentResolveInput,
} from './UniversalApprovalIntentResolver.js';
import { ProceduralSkillSynthesizer } from '../../../ecosystem/skills/ProceduralSkillSynthesizer.js';
import { logger } from '../../../../logger.js';
import {
  MemoryAgentWorkflowQueueStore,
  type AgentRunWorkflowCommitRequest,
  type AgentRunWorkflowCommitResult,
  type AgentWorkflowQueueStore,
  type AgentWorkflowQueueStoreDescriptor,
  type AgentWorkflowQueueUpsertOptions,
} from './AgentWorkflowQueueStore.js';

import { resolveAgentGatewayTraceId, withAgentGatewayTraceMetadata } from './AgentGatewayTelemetry.js';

import { ChannelFormattingService, type ChannelMessagePlatform } from '../../../channels/application/formatting/ChannelFormattingService.js';
import { resolveOutboundCharLimitOverride } from '../../../channels/application/formatting/ChannelMessageLimitDirectory.js';
import { ChannelMeshOnboardingGate } from '../../../channels/application/onboarding/ChannelMeshOnboardingGate.js';
import { TypingHeartbeat } from '../../../channels/application/presence/TypingHeartbeat.js';
import type { ChannelPolicyManager } from '../../../channels/application/policies/ChannelPolicyManager.js';
import {
  renderApprovalPromptForSurface,
  resolveSurfaceCapabilityPresentation,
  supportsSurfacePromptCardEdits,
} from '../../../channels/application/capabilities/SurfaceCapabilityGate.js';
import { formatChannelApprovalString } from '../../../../i18n/localization/channelApprovalStrings.js';
import {
  buildOutboundReplyEditEvent,
  buildOutboundReplyEvent,
  buildOutboundTypingEvent,
  type CanonicalChannelPlatform,
} from '../../../channels/domain/contracts/ChannelMessageContract.js';
import type { ApprovalMenuRegistrationOptions } from '../../../../domain/governance/infrastructure/approvals/ApprovalCoordinator.js';
import { config } from '../../../../shared/config/index.js';
import { computeRetryDelayMs } from '../../../providers/infrastructure/protocols/RetryPolicyEngine.js';

import type { StrongCapabilityLoopSnapshot } from './CapabilityLoopGovernanceService.js';
import {
  RuntimePromotionGovernanceService,
  type RuntimePromotionGovernanceSnapshot,
} from './RuntimePromotionGovernanceService.js';
import { AgentLLMRuntime } from './AgentLLMRuntime.js';

import type {
  UniversalAgentApprovalDecisionResult,
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
  UniversalAgentSteeringEntry,
  UniversalAgentWorkflowJob,
  UniversalApprovalRequest,
  UniversalReplyPacket,
} from './UniversalAgentRuntimeTypes.js';
import { asErrorLike, errorMessage } from '../../../../utils/errorLike.js';
import { logger } from '../../../../logger.js';
import { normalizeAgentPermissionChoice } from '../../../../contracts/permission/AgentPermissionContract.js';
import { getAgentPermissionService } from '../../../../domain/governance/infrastructure/permissions/AgentPermissionService.js';
import { assertSurfaceApproveGate } from '../../../../domain/../domain/surface/application/services/surface/SurfaceApprovalGate.js';
import { ApprovalCoordinator } from '../../../../domain/governance/infrastructure/approvals/ApprovalCoordinator.js';
import { RiskGovernor } from '../../../../domain/surface/application/approval/RiskGovernor.js';
import {
  SemanticApprovalClassifier,
  type ILlmProvider,
} from '../../../../domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.js';
import type { TrustedOperatorModeService } from '../../../../domain/governance/infrastructure/telemetry/TrustedOperatorModeService.js';
export type ZavorthAgentGatewayRuntime = AgentRunServiceRuntime & {
  runStore?: AgentRunStore | null;
  workflowQueueStore?: AgentWorkflowQueueStore | null;
  workflowWorkerId?: string;
  workflowLeaseMs?: number;
  workflowBackoffMs?: number;
  workflowMaxBackoffMs?: number;
  workflowMaxAttempts?: number;
  runtimePromotionGovernance?: RuntimePromotionGovernanceService | null;
  agentLLMRuntime?: AgentLLMRuntime | null;
  /** Trusted Operator posture source for green-lane read-only auto-approvals. */
  trustedOperator?: Pick<TrustedOperatorModeService, 'decide' | 'isEnabled'>;
};

export type ZavorthAgentGatewaySnapshot = {
  generatedAt: string;
  source: {
    kind: 'universal-agent-runtime';
    label: 'Zavorth Agent Gateway';
  };
  activeRun: UniversalAgentRun | null;
  runs: UniversalAgentRun[];
  runObservatory: UniversalAgentRunObservatorySnapshot;
  capabilityLoopGovernance: StrongCapabilityLoopSnapshot | null;
  runtimePromotionGovernance: RuntimePromotionGovernanceSnapshot;
  workflowJobs: UniversalAgentWorkflowJob[];
  workflowQueue: AgentWorkflowQueueStoreDescriptor;
};

export type ZavorthAgentGatewaySnapshotOptions = {
  activeRunId?: string | null;
  activeTraceId?: string | null;
  activeSessionId?: string | null;
  runStatus?: UniversalAgentRunObservatoryQuery['status'];
  runLimit?: number | null;
};


export type ZavorthAgentGatewayApprovalIntentInput = Omit<UniversalApprovalIntentResolveInput, 'runs'>;

export type ZavorthAgentGatewayCancelRunOptions = {
  reason?: string | null;
  requestedBy?: string | null;
  decidingPresenterMenuKeys?: string[] | null;
};

export type ZavorthAgentGatewayCancelRunResult = WorkflowRunCancellationResult;

export type ZavorthAgentGatewaySteerAction = 'add' | 'cancel' | 'replace';

export type ZavorthAgentGatewaySteerInput = AgentRunSteeringInput & {
  action?: ZavorthAgentGatewaySteerAction;
  runId?: string | null;
  steeringId?: string | null;
};

export type ZavorthAgentGatewaySteerResult = {
  ok: boolean;
  action: ZavorthAgentGatewaySteerAction;
  run: UniversalAgentRun | null;
  steering: UniversalAgentSteeringEntry | null;
  ack: {
    id: string;
    runId: string;
    steeringId: string;
    status: UniversalAgentSteeringEntry['status'];
    createdAt: string;
  } | null;
  error?: string | null;
};


type PendingExecution = {
  request: UniversalAgentRequest;
  options: AgentRunExecutionOptions;
};

function normalizeText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function toSerializableRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  try {
    const parsed = JSON.parse(JSON.stringify(value));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (error: unknown) {
    return {};
  }
}

function isTerminalWorkflowStatus(job: UniversalAgentWorkflowJob): boolean {
  return job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled';
}

function isTerminalRunStatus(run: UniversalAgentRun | null | undefined): boolean {
  return run?.status === 'completed' || run?.status === 'failed' || run?.status === 'cancelled';
}

/** Fail-closed mapping: only exposure-safe reads map to the operator's low risk. */
function mapApprovalRiskToOperatorRisk(risk: UniversalApprovalRequest['risk']): 'low' | 'medium' | 'high' {
  if (risk === 'safe') return 'low';
  if (risk === 'danger') return 'high';
  return 'medium';
}

export class ZavorthAgentGateway {
  private readonly runService: AgentRunService;
  private readonly runStore: AgentRunStore;
  private readonly workflowQueueStore: AgentWorkflowQueueStore;
  private readonly workflowWorkerId: string;
  private readonly workflowLeaseMs: number;
  private readonly workflowBackoffMs: number;
  private readonly workflowMaxBackoffMs: number;
  private readonly workflowMaxAttempts: number;
  private readonly runs = new Map<string, UniversalAgentRun>();
  private readonly inFlightRuns = new Map<string, UniversalAgentRun>();
  private readonly workflowJobs = new Map<string, UniversalAgentWorkflowJob>();
  private readonly pendingExecutions = new Map<string, PendingExecution>();
  private readonly now: () => Date;
  private readonly runtimePromotionGovernance: RuntimePromotionGovernanceService;
  private readonly agentLLMRuntime: AgentLLMRuntime | null;
  private readonly approvalCoordinator: ApprovalCoordinator;
  private readonly channelMeshPresenterTargets = new Map<string, ChannelMeshPresenterTarget>();
  private readonly proactivePromptLedger = new Map<string, Set<string>>();
  private readonly trustedOperator?: Pick<TrustedOperatorModeService, 'decide' | 'isEnabled'>;
  private readonly channelMeshPresenter: ZavorthAgentGatewayChannelMesh;
  private readonly workflowWorker: ZavorthAgentGatewayWorkflowWorker;

  constructor(runtime: ZavorthAgentGatewayRuntime = {}) {
    const upstreamOnRunCreated = runtime.onRunCreated;
    const upstreamOnRunCompleted = runtime.onRunCompleted;
    this.runService = new AgentRunService({
      ...runtime,
      onRunCreated: (run, request) => {
        upstreamOnRunCreated?.(run, request);
        this.inFlightRuns.set(run.id, run);
        this.runs.set(run.id, run);
        this.persistRun(run);
      },
      onRunCompleted: (run, request, replyText) => {
        upstreamOnRunCompleted?.(run, request, replyText);
        this.inFlightRuns.delete(run.id);
        this.runs.set(run.id, run);
      },
    });
    this.runStore = runtime.runStore || new MemoryAgentRunStore();
    this.workflowQueueStore = runtime.workflowQueueStore || new MemoryAgentWorkflowQueueStore();
    this.now = runtime.now || (() => new Date());
    this.workflowWorkerId = normalizeText(
      runtime.workflowWorkerId,
      'worker-' + process.pid + '-' + Math.random().toString(36).slice(2, 8),
    );
    this.workflowLeaseMs = Math.max(1000, runtime.workflowLeaseMs || 15_000);
    this.workflowBackoffMs = Math.max(500, runtime.workflowBackoffMs || 1000);
    this.workflowMaxBackoffMs = Math.max(this.workflowBackoffMs, runtime.workflowMaxBackoffMs || 60_000);
    this.workflowMaxAttempts = Math.max(1, runtime.workflowMaxAttempts || 5);
    this.runtimePromotionGovernance =
      runtime.runtimePromotionGovernance ||
      new RuntimePromotionGovernanceService({
        now: this.now,
      });
    this.agentLLMRuntime = runtime.agentLLMRuntime ?? null;
    this.trustedOperator = runtime.trustedOperator;
    // Phase C5.2 wiring: the governed 3-tier approval pipeline is live in
    // production — the canonical AgentLLM runtime backs the semantic
    // classifier, and the deterministic RiskGovernor is the only authority
    // that may let a free-text proposal act. Without an agent LLM runtime
    // the classifier stays provider-less and free prose stays agent-owned.
    this.approvalCoordinator = new ApprovalCoordinator(this, () => Date.now(), {
      classifier: new SemanticApprovalClassifier(
        createApprovalSemanticLlmProvider(this.agentLLMRuntime),
      ),
      riskGovernor: new RiskGovernor(),
    });

    this.channelMeshPresenter = new ZavorthAgentGatewayChannelMesh({
      approvalCoordinator: this.approvalCoordinator,
      channelMeshPresenterTargets: this.channelMeshPresenterTargets,
      proactivePromptLedger: this.proactivePromptLedger,
      handle: (request, options) => this.handle(request, options),
      listRuns: (limit) => this.listRuns(limit),
      findPendingApproval: (ref) => this.findPendingApproval(ref),
      nowIso: () => this.nowIso(),
    });

    this.workflowWorker = new ZavorthAgentGatewayWorkflowWorker({
      workflowQueueStore: this.workflowQueueStore,
      workflowJobs: this.workflowJobs,
      workflowWorkerId: this.workflowWorkerId,
      workflowLeaseMs: this.workflowLeaseMs,
      workflowBackoffMs: this.workflowBackoffMs,
      workflowMaxBackoffMs: this.workflowMaxBackoffMs,
      workflowMaxAttempts: this.workflowMaxAttempts,
      runService: this.runService,
      runs: this.runs,
      pendingExecutions: this.pendingExecutions,
      persistWorkflowJob: (job, options) => this.persistWorkflowJob(job, options),
      commitRunAndJobs: (request) => this.commitRunAndJobs(request),
      getRun: (runId) => this.getRun(runId),
      getPersistedRun: (runId) => this.runStore.getRun(runId),
      refreshRuns: () => this.refreshRuns(),
      refreshWorkflowJobs: () => this.refreshWorkflowJobs(),
      nowIso: () => this.nowIso(),
      addMs: (val, ms) => this.addMs(val, ms),
    });

    this.hydrateRuns();
    this.hydrateWorkflowJobs();
    this.workflowWorker.reconcileWorkflowStates();
  }
  public getAgentLLMRuntime(): AgentLLMRuntime | null {
    return this.agentLLMRuntime;
  }

  public attachSelfModificationService(service: ZavorthAgentGatewayRuntime['selfModificationService']): void {
    this.runService.attachSelfModificationService(service);
  }

  public attachWatchModeService(service: ZavorthAgentGatewayRuntime['watchModeService']): void {
    this.runService.attachWatchModeService(service);
  }

  public attachRuntimeEventBus(service: ZavorthAgentGatewayRuntime['runtimeEventBus']): void {
    this.runService.attachRuntimeEventBus(service);
  }

  public addRuntimeEventBus(service: ZavorthAgentGatewayRuntime['runtimeEventBus']): void {
    this.runService.addRuntimeEventBus(service);
  }

  public removeRuntimeEventBus(service: ZavorthAgentGatewayRuntime['runtimeEventBus']): void {
    this.runService.removeRuntimeEventBus(service);
  }

  public attachChannelMeshEventBus(
    eventBus: ChannelMeshEventBusLike | null | undefined,
    options: AgentRunExecutionOptions = {},
    bridgeOptions: ChannelMeshBridgeOptions = {},
  ): ChannelMeshBridgeSubscription {
    return this.channelMeshPresenter.attachChannelMeshEventBus(eventBus, options, bridgeOptions);
  }

  public registerChannelMeshApprovalMenu(
    platform: string,
    chatId: string,
    approvalRefs: string[],
    options: ApprovalMenuRegistrationOptions = {},
  ): void {
    this.channelMeshPresenter.registerChannelMeshApprovalMenu(platform, chatId, approvalRefs, options);
  }

  private dismissCrossSurfacePresenters(
    resolvedRefs: string[],
    decidingMenuKeys: string[],
    action: 'approve' | 'deny',
  ): void {
    this.channelMeshPresenter.dismissCrossSurfacePresenters(resolvedRefs, decidingMenuKeys, action);
  }

  private async broadcastPendingApprovalPrompts(run: UniversalAgentRun): Promise<void> {
    return this.channelMeshPresenter.broadcastPendingApprovalPrompts(run);
  }

  private decidingMenuKeysFromOptions(options: {
    sessionId?: string | null;
    decidingPresenterMenuKeys?: string[] | null;
  }): string[] {
    const sessionKey = normalizeText(options.sessionId);
    const explicitKeys = (options.decidingPresenterMenuKeys || [])
      .map((key) => normalizeText(key))
      .filter(Boolean);
    if (sessionKey) {
      return [sessionKey, ...explicitKeys];
    }
    return explicitKeys;
  }
  public async handle(
    input: UniversalAgentRequest,
    options: AgentRunExecutionOptions = {},
  ): Promise<UniversalAgentRunResult> {
    const controller = new AbortController();
    let controlledRunId: string | null = null;
    const signal = combineAgentRunAbortSignals(options.signal, controller.signal);
    const authority = {
      revalidate: async (run: UniversalAgentRun): Promise<boolean> => {
        if (!controlledRunId) {
          controlledRunId = run.id;
          this.workflowWorker.registerExecutionController(run.id, controller);
        }
        const persisted = this.runStore.getRun(run.id);
        const current = Boolean(
          persisted
          && !isTerminalRunStatus(persisted)
          && persisted.version === run.version,
        );
        return current && (options.authority ? options.authority.revalidate(run) : true);
      },
    };

    try {
      const result = await this.runService.run(input, {
        ...options,
        signal,
        authority,
      });
      this.inFlightRuns.delete(result.run.id);
      if (result.run.status !== 'waiting_approval') {
        return this.finalizeDirectRun(result);
      }

      const pendingApproval = result.run.approvals.find((approval) => approval.status === 'pending');
      const persistedRun = this.runStore.getRun(result.run.id);
      const existingJob = pendingApproval
        ? this.findWorkflowJob(result.run.id, pendingApproval.id)
        : null;
      const job = this.ensureWorkflowJobForWaitingApproval(result.run, input);
      if (!job || !pendingApproval) {
        throw new Error(`Run ${result.run.id} entered waiting_approval without a pending approval job.`);
      }
      const operationId = `workflow.waiting:${result.run.id}:${pendingApproval.id}`;
      const committed = this.commitRunAndJobs({
        receiptKey: operationId,
        operationId,
        operation: 'waiting_approval',
        run: {
          next: result.run,
          expected: persistedRun
            ? {
                exists: true,
                version: persistedRun.version ?? 0,
                status: persistedRun.status,
              }
            : { exists: false },
        },
        affectedJobs: [{
          next: job,
          expected: existingJob
            ? {
                exists: true,
                version: existingJob.version ?? 0,
                status: existingJob.status,
              }
            : { exists: false },
        }],
      });
      if (committed.outcome !== 'applied' || !committed.run) {
        this.refreshRuns();
        this.refreshWorkflowJobs();
        throw new Error(`Could not commit waiting approval state for agent run ${result.run.id}.`);
      }

      result.run = committed.run;
      this.pendingExecutions.set(result.run.id, {
        request: input,
        options,
      });
      result.run = await this.applyTrustedOperatorAutoApprovals(result.run);
      await this.broadcastPendingApprovalPrompts(result.run);
      return result;
    } finally {
      if (controlledRunId) {
        this.workflowWorker.unregisterExecutionController(controlledRunId, controller);
      }
    }
  }

  /**
   * Trusted Operator connection: green-lane read-only approvals resolve
   * immediately through the standard approve path instead of prompting any
   * surface. Yellow/red lanes and DiskMutationGate stay untouched; the
   * declarative agent.autoApproveReadOnly flag gates the green lane inside
   * the operator service itself.
   */
  private async applyTrustedOperatorAutoApprovals(run: UniversalAgentRun): Promise<UniversalAgentRun> {
    if (!this.trustedOperator || !this.trustedOperator.isEnabled()) {
      return run;
    }
    let current = run;
    const approvalIds = run.approvals.map((approval) => approval.id);
    for (const approvalId of approvalIds) {
      if (isTerminalRunStatus(current)) {
        break;
      }
      const approval = current.approvals.find((candidate) => candidate.id === approvalId);
      if (!approval || approval.status !== 'pending') {
        continue;
      }
      const decision = this.trustedOperator.decide({
        description: `${approval.title} ${approval.reason || ''}`.trim(),
        risk: mapApprovalRiskToOperatorRisk(approval.risk),
        mutation: false,
      });
      if (!decision.autoApprove) {
        continue;
      }
      try {
        await this.approve(approval.id, {
          choice: 'once',
          surface: 'trusted-operator',
          sessionId: current.sessionId,
        });
        current = this.runs.get(current.id) || current;
        logger.info('[ZavorthAgentGateway] Trusted Operator auto-approved a green-lane read-only approval.', {
          runId: current.id,
          approvalId: approval.id,
        });
      } catch (error: unknown) {
        current = this.runs.get(current.id) || current;
        const err = asErrorLike(error);
        logger.warn('[ZavorthAgentGateway] Trusted Operator auto-approval did not commit; refreshed run authority retained.', err);
      }
    }
    return current;
  }

  public async approve(
    ref: string,
    options: AgentRunExecutionOptions & {
      totp?: string | null;
      surface?: string | null;
      /** standard style: once | session | always | deny */
      choice?: string | null;
      workspaceId?: string | null;
      sessionId?: string | null;
      /** Menu keys of the presenter chats whose own decision resolved the ref. */
      decidingPresenterMenuKeys?: string[] | null;
    } = {},
  ): Promise<UniversalAgentApprovalDecisionResult | null> {
    const target = this.findPendingApproval(ref);
    if (!target) {
      return null;
    }

    const { run: targetRun, approval: targetApproval } = target;

    const choice = normalizeAgentPermissionChoice(options.choice) || 'once';

    if (choice === 'deny') {
      return this.reject(ref);
    }

    const run = structuredClone(targetRun);
    const approval = run.approvals.find((candidate) => candidate.id === targetApproval.id);
    if (!approval) {
      throw new Error(`Approval ${targetApproval.id} disappeared before it could be committed.`);
    }

    // Standard permission memory (session / always) then explicit approve.
    const permissions = getAgentPermissionService({ projectRoot: process.cwd() });
    const remembered = permissions.respond({
      choice,
      toolName: String((approval as { toolName?: string }).toolName || approval.title || 'tool'),
      pattern: String(approval.reason || approval.id),
      risk: approval.risk,
      workspaceId: options.workspaceId || run.sessionId || null,
      sessionId: options.sessionId || run.sessionId || null,
      actorId: 'operator',
      surface: options.surface || 'agent-gateway',
    });

    assertSurfaceApproveGate({
      surface: options.surface || 'agent-gateway',
      riskLevel: approval.risk,
      approvalGranted: remembered.allowed,
    });

    const now = this.nowIso();
    approval.status = 'approved';
    run.updatedAt = now;
    run.events.push({
      id: `${approval.id}:approved`,
      runId: run.id,
      kind: 'approval',
      title: 'Approval received',
      detail: `${approval.title} (${choice})`,
      status: 'done',
      createdAt: now,
      metadata: {
        approvalId: approval.id,
        choice,
        permissionScope: remembered.scope,
        permissionMessage: remembered.message,
      },
    });
    const pending = this.pendingExecutions.get(run.id);
    const existingJob = this.findWorkflowJob(run.id, approval.id);
    const job = this.ensureWorkflowJobForApproval(
      run,
      pending?.request || this.buildRequestFromRun(run),
      approval,
      'queued',
    );
    const resumeRequest = pending?.request || job.request || this.buildRequestFromRun(run);
    job.request = this.serializeRequestForWorkflow(resumeRequest, run);
    job.status = 'queued';
    job.updatedAt = now;
    job.lastError = null;
    job.nextRunAt = now;
    job.leaseOwner = null;
    job.leaseExpiresAt = null;
    job.lockedAt = null;
    job.heartbeatAt = null;
    job.failedAt = null;
    job.metadata = {
      ...(job.metadata || {}),
      approvedAt: now,
    };

    run.status = 'queued';
    run.summary = 'Approval recorded. Durable execution is waiting for an available executor.';
    run.updatedAt = now;
    run.events.push({
      id: `${job.id}:queued`,
      runId: run.id,
      kind: 'status',
      title: 'Execution queued durably',
      detail: 'The request survived the restart and is waiting for an available worker or executor.',
      status: 'pending',
      createdAt: now,
      metadata: {
        workflowJobId: job.id,
      },
    });
    const operationId = `workflow.approval:${run.id}:${approval.id}:queued`;
    const queued = this.commitRunAndJobs({
      receiptKey: operationId,
      operationId,
      operation: 'approval_queued',
      run: {
        next: run,
        expected: {
          exists: true,
          version: targetRun.version ?? 0,
          status: targetRun.status,
        },
      },
      affectedJobs: [{
        next: job,
        expected: existingJob
          ? {
              exists: true,
              version: existingJob.version ?? 0,
              status: existingJob.status,
            }
          : { exists: false },
      }],
    });
    if (queued.outcome !== 'applied' || !queued.run) {
      this.refreshRuns();
      this.refreshWorkflowJobs();
      return null;
    }
    this.dismissCrossSurfacePresenters(
      [approval.id],
      this.decidingMenuKeysFromOptions(options),
      'approve',
    );

    const executionOptions = this.mergeExecutionOptions(pending?.options, options);
    if (!this.runService.canExecute(executionOptions, resumeRequest)) {
      return {
        ok: true,
        run,
        replies: this.buildReplies(run, run.summary, now),
        approval,
        decision: 'approved',
        resumed: false,
        queued: true,
        workflowJob: job,
        error: null,
      };
    }

    const executionJob = structuredClone(job);
    const executionRun = structuredClone(run);
    const result = await this.executeWorkflowJob(executionJob, executionRun, resumeRequest, executionOptions);
    this.pendingExecutions.delete(run.id);
    this.runs.set(result.run.id, result.run);
    this.workflowJobs.set(executionJob.id, executionJob);
    return {
      ...result,
      approval,
      decision: 'approved',
      resumed: result.ok,
      queued: false,
      workflowJob: executionJob,
      error: result.ok ? null : result.run.summary,
    };
  }

  public cancelRun(
    runId: string,
    options: ZavorthAgentGatewayCancelRunOptions = {},
  ): ZavorthAgentGatewayCancelRunResult {
    return this.cancelRunWithOperation(runId, {
      ...options,
      operation: 'run_cancelled',
    });
  }

  private cancelRunWithOperation(
    runId: string,
    options: ZavorthAgentGatewayCancelRunOptions & {
      operation: 'run_cancelled' | 'approval_rejected';
      approvalId?: string | null;
    },
  ): ZavorthAgentGatewayCancelRunResult {
    const result = this.workflowWorker.cancelRun(runId, options);
    if (result.outcome !== 'cancelled' || !result.run) {
      return result;
    }
    this.pendingExecutions.delete(runId);
    this.inFlightRuns.delete(runId);
    const rejectedApprovalIds = result.run.approvals
      .filter((approval) => approval.status === 'rejected')
      .map((approval) => approval.id);
    if (rejectedApprovalIds.length > 0) {
      this.dismissCrossSurfacePresenters(
        rejectedApprovalIds,
        this.decidingMenuKeysFromOptions({
          decidingPresenterMenuKeys: options.decidingPresenterMenuKeys,
        }),
        'deny',
      );
    }
    return result;
  }

  public async reject(
    ref: string,
    options: { reason?: string | null; decidingPresenterMenuKeys?: string[] | null } = {},
  ): Promise<UniversalAgentApprovalDecisionResult | null> {
    this.refreshRuns();
    this.refreshWorkflowJobs();
    const target = this.findPendingApproval(ref);
    if (!target) {
      return null;
    }
    const rejected = this.cancelRunWithOperation(target.run.id, {
      ...options,
      operation: 'approval_rejected',
      approvalId: target.approval.id,
    });
    if (rejected.outcome !== 'cancelled' || !rejected.run) {
      return null;
    }
    return {
      ok: true,
      run: rejected.run,
      replies: rejected.replies,
      approval: rejected.run.approvals.find((approval) => approval.id === target.approval.id) || null,
      decision: 'rejected',
      resumed: false,
      queued: false,
      workflowJob: rejected.workflowJobs.find((job) => job.approvalId === target.approval.id) || null,
      error: null,
    };
  }

  public async resolveApprovalIntent(
    input: ZavorthAgentGatewayApprovalIntentInput,
    options: AgentRunExecutionOptions & { decidingPresenterMenuKeys?: string[] | null } = {},
  ): Promise<UniversalApprovalIntentDecisionResult> {
    const resolver = new UniversalApprovalIntentResolver();
    const resolution = resolver.resolve({
      ...input,
      runs: Array.from(this.runs.values()),
    });
    if (resolution.status !== 'resolved' || !resolution.decision || !resolution.target) {
      return {
        ok: false,
        resolution,
        result: null,
        error: resolution.reason,
      };
    }

    const ref = resolution.ref || resolution.target.approval.id;
    const decidingPresenterMenuKeys = options.decidingPresenterMenuKeys || null;
    const result =
      resolution.decision === 'approved'
        ? await this.approve(ref, { ...options, decidingPresenterMenuKeys })
        : await this.reject(ref, { decidingPresenterMenuKeys });

    return {
      ok: Boolean(result),
      resolution,
      result,
      error: result ? null : 'Universal approval not found or already resolved.',
    };
  }

  public async processQueuedWorkflows(
    options: ZavorthAgentGatewayProcessQueueOptions = {},
  ): Promise<UniversalAgentRunResult[]> {
    return this.workflowWorker.processQueuedWorkflows(options);
  }

  public heartbeatWorkflowJob(jobId: string, fencingToken?: number): UniversalAgentWorkflowJob | null {
    return this.workflowWorker.heartbeatWorkflowJob(jobId, fencingToken);
  }
  public getRun(runId: string): UniversalAgentRun | null {
    const cached = this.runs.get(runId);
    if (cached) {
      return cached;
    }
    const persisted = this.runStore.getRun(runId);
    if (persisted) {
      this.runs.set(persisted.id, this.ensureRunTraceId(persisted));
    }
    return this.runs.get(runId) || null;
  }

  public listRuns(limit = 20): UniversalAgentRun[] {
    return Array.from(this.runs.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit);
  }

  public steer(input: ZavorthAgentGatewaySteerInput): ZavorthAgentGatewaySteerResult {
    this.refreshRuns();
    const action = input.action || 'add';
    const run = this.resolveSteeringRun(input);
    if (!run) {
      return {
        ok: false,
        action,
        run: null,
        steering: null,
        ack: null,
        error: 'active_run_not_found',
      };
    }
    if (isTerminalRunStatus(run)) {
      return {
        ok: false,
        action,
        run,
        steering: null,
        ack: null,
        error: 'run_not_active',
      };
    }

    let steering: UniversalAgentSteeringEntry | null = null;
    if (action === 'cancel') {
      steering = this.runService.cancelSteering(
        run,
        normalizeText(input.steeringId || input.queueItemId),
        normalizeText(input.text, 'Cancelled by operator.'),
        toSerializableRecord(input.metadata),
      );
    } else if (action === 'replace') {
      steering = this.runService.replaceSteering(
        run,
        normalizeText(input.steeringId || input.replaceTargetId || input.queueItemId),
        input,
      );
    } else {
      steering = this.runService.recordSteering(run, input);
    }

    if (!steering) {
      return {
        ok: false,
        action,
        run,
        steering: null,
        ack: null,
        error: action === 'cancel' ? 'steering_not_found' : 'steering_replace_target_not_found',
      };
    }

    this.runs.set(run.id, run);
    this.persistRun(run);
    return {
      ok: true,
      action,
      run,
      steering,
      ack: {
        id: steering.ackId,
        runId: run.id,
        steeringId: steering.id,
        status: steering.status,
        createdAt: steering.updatedAt,
      },
      error: null,
    };
  }

  public queryRuns(query: UniversalAgentRunObservatoryQuery = {}): UniversalAgentRunObservatorySnapshot {
    return queryUniversalAgentRuns({
      runs: this.listRuns(200),
      query,
      generatedAt: this.nowIso(),
    });
  }

  private resolveSteeringRun(
    input: Pick<ZavorthAgentGatewaySteerInput, 'runId' | 'sessionId'>,
  ): UniversalAgentRun | null {
    const runId = normalizeText(input.runId);
    if (runId) {
      return this.runs.get(runId) || null;
    }
    const sessionId = normalizeText(input.sessionId);
    const runs = this.listRuns(200);
    if (sessionId) {
      return (
        runs.find((run) => run.sessionId === sessionId && !isTerminalRunStatus(run)) ||
        runs.find((run) => run.sessionId === sessionId) ||
        null
      );
    }
    return runs.find((run) => !isTerminalRunStatus(run)) || runs[0] || null;
  }

  public buildReplies(run: UniversalAgentRun, text: string, createdAt: string): UniversalReplyPacket[] {
    return this.workflowWorker.buildReplies(run, text, createdAt);
  }

  public listWorkflowJobs(limit = 20): UniversalAgentWorkflowJob[] {
    return Array.from(this.workflowJobs.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit);
  }

  public buildSnapshot(input: ZavorthAgentGatewaySnapshotOptions = {}): ZavorthAgentGatewaySnapshot {
    const runs = this.listRuns();
    const runObservatory = this.queryRuns({
      runId: input.activeRunId,
      traceId: input.activeTraceId,
      sessionId: input.activeSessionId,
      status: input.runStatus,
      limit: input.runLimit ?? 50,
    });
    const activeRun = input.activeRunId
      ? this.getRun(input.activeRunId)
      : input.activeTraceId || input.runStatus
        ? runObservatory.runs[0]?.run || null
        : input.activeSessionId
          ? runs.find((run) => run.sessionId === input.activeSessionId) || null
          : runs[0] || null;

    const capabilityLoopGovernance = this.resolveCapabilityLoopSnapshot(activeRun);
    return {
      generatedAt: this.nowIso(),
      source: {
        kind: 'universal-agent-runtime',
        label: 'Zavorth Agent Gateway',
      },
      activeRun,
      runs,
      runObservatory,
      capabilityLoopGovernance,
      runtimePromotionGovernance: this.runtimePromotionGovernance.buildSnapshot({
        generatedAt: this.nowIso(),
        activeRun,
        capabilityLoopGovernance,
      }),
      workflowJobs: this.listWorkflowJobs(50),
      workflowQueue: this.workflowQueueStore.describe(),
    };
  }

  private resolveCapabilityLoopSnapshot(run: UniversalAgentRun | null): StrongCapabilityLoopSnapshot | null {
    const candidate = toSerializableRecord(run?.metadata?.capabilityLoopGovernance);
    return candidate.schemaVersion === 1 && candidate.source === 'CapabilityLoopGovernanceService'
      ? (candidate as StrongCapabilityLoopSnapshot)
      : null;
  }

  public findPendingApproval(ref: string): { run: UniversalAgentRun; approval: UniversalApprovalRequest } | null {
    const normalizedRef = String(ref || '').trim();
    if (!normalizedRef) {
      return null;
    }

    for (const run of this.runs.values()) {
      const approval = run.approvals.find(
        (candidate) =>
          candidate.status === 'pending' &&
          (candidate.id === normalizedRef || candidate.runId === normalizedRef || run.id === normalizedRef),
      );
      if (approval) {
        return { run, approval };
      }
    }

    return null;
  }

  private async executeWorkflowJob(
    job: UniversalAgentWorkflowJob,
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    options: AgentRunExecutionOptions,
  ): Promise<UniversalAgentRunResult> {
    return this.workflowWorker.executeWorkflowJob(job, run, request, options);
  }

  private ensureWorkflowJobForWaitingApproval(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): UniversalAgentWorkflowJob | null {
    return this.workflowWorker.ensureWorkflowJobForWaitingApproval(run, request);
  }

  private ensureWorkflowJobForApproval(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    approval: UniversalApprovalRequest,
    status: UniversalAgentWorkflowJob['status'],
  ): UniversalAgentWorkflowJob {
    return this.workflowWorker.ensureWorkflowJobForApproval(run, request, approval, status);
  }

  private findWorkflowJob(runId: string, approvalId: string): UniversalAgentWorkflowJob | null {
    return this.workflowWorker.findWorkflowJob(runId, approvalId);
  }

  private serializeRequestForWorkflow(input: UniversalAgentRequest, run: UniversalAgentRun): UniversalAgentRequest {
    return this.workflowWorker.serializeRequestForWorkflow(input, run);
  }

  private buildRequestFromRun(run: UniversalAgentRun): UniversalAgentRequest {
    return this.workflowWorker.buildRequestFromRun(run);
  }

  private mergeExecutionOptions(
    base: AgentRunExecutionOptions | undefined,
    override: AgentRunExecutionOptions,
  ): AgentRunExecutionOptions {
    return this.workflowWorker.mergeExecutionOptions(base, override);
  }
  private hydrateRuns(): void {
    for (const run of this.runStore.listRuns({ limit: 200 })) {
      this.runs.set(run.id, this.ensureRunTraceId(run));
    }
  }

  private refreshRuns(): void {
    this.runs.clear();
    this.hydrateRuns();
    for (const run of this.inFlightRuns.values()) {
      this.runs.set(run.id, run);
    }
  }

  private hydrateWorkflowJobs(): void {
    for (const job of this.workflowQueueStore.listJobs({ limit: 200 })) {
      this.workflowJobs.set(job.id, job);
    }
  }

  private refreshWorkflowJobs(): void {
    this.workflowJobs.clear();
    this.hydrateWorkflowJobs();
  }

  private commitRunAndJobs(
    request: AgentRunWorkflowCommitRequest,
  ): AgentRunWorkflowCommitResult {
    const commit = this.workflowQueueStore.commitRunAndJobs;
    if (!commit) {
      throw new Error(
        `Workflow queue adapter ${this.workflowQueueStore.describe().kind} does not support atomic run/workflow commits.`,
      );
    }
    const result = commit.call(this.workflowQueueStore, this.runStore, request);
    if (result.outcome !== 'applied') {
      return result;
    }
    if (request.run.next) {
      if (!result.run) {
        throw new Error(`Atomic commit ${request.operationId} did not return the committed run.`);
      }
      Object.assign(request.run.next, result.run);
      result.run = request.run.next;
      this.runs.set(result.run.id, result.run);
    }
    request.affectedJobs.forEach((job, index) => {
      const persisted = result.jobs[index];
      if (!persisted) {
        throw new Error(`Atomic commit ${request.operationId} did not return workflow job ${job.next.id}.`);
      }
      Object.assign(job.next, persisted);
      result.jobs[index] = job.next;
      this.workflowJobs.set(job.next.id, job.next);
    });
    return result;
  }

  private finalizeDirectRun(result: UniversalAgentRunResult): UniversalAgentRunResult {
    const persisted = this.runStore.getRun(result.run.id);
    if (!persisted) {
      throw new Error(`Cannot finalize missing agent run ${result.run.id}.`);
    }
    const atomicCommitAvailable = this.workflowQueueStore.commitRunAndJobs
      && (this.workflowQueueStore.describe().kind !== 'memory' || this.runStore instanceof MemoryAgentRunStore);
    if (!atomicCommitAvailable) {
      this.persistRun(result.run);
      this.scheduleSkillSynthesis(result);
      return result;
    }

    const operation = result.run.status === 'completed'
      ? 'workflow_completed'
      : result.run.status === 'cancelled'
        ? 'run_cancelled'
        : 'workflow_failed';
    const operationId = `workflow.direct:${result.run.id}:${result.run.status}:${persisted.version ?? 0}`;
    const committed = this.commitRunAndJobs({
      receiptKey: operationId,
      operationId,
      operation,
      run: {
        next: result.run,
        expected: {
          exists: true,
          version: persisted.version ?? 0,
          status: persisted.status,
        },
      },
      affectedJobs: [],
    });
    if (committed.outcome !== 'applied') {
      this.refreshRuns();
      result.run = this.runStore.getRun(result.run.id) || committed.run || result.run;
      result.ok = false;
      result.replies = [];
      return result;
    }
    result.run = committed.run || result.run;
    this.scheduleSkillSynthesis(result);
    return result;
  }

  private scheduleSkillSynthesis(result: UniversalAgentRunResult): void {
    if (!result.ok || result.run.status !== 'completed') return;
    const toolEvents = result.run.events.filter(
      (event) => event.kind === 'tool' && event.status === 'done' && Boolean(event.title),
    );
    const distinctTools = Array.from(new Set(toolEvents.map((event) => String(event.title))));
    if (distinctTools.length < 3) return;
    const finalReply = result.replies.map((reply) => reply.text).filter(Boolean).join('\n') || result.run.summary;
    if (!finalReply) return;
    const synthesizer = new ProceduralSkillSynthesizer();
    void synthesizer
      .maybeSynthesize({
        taskId: result.run.id,
        trajectory: [
          { turnIndex: 0, role: 'user', content: result.run.input },
          {
            turnIndex: 1,
            role: 'assistant',
            content: finalReply,
            toolCalls: distinctTools.map((name) => ({ name, args: {} })),
          },
          { turnIndex: 2, role: 'tool', content: `Completed with tools: ${distinctTools.join(', ')}` },
        ],
        succeeded: true,
      })
      .catch((err: unknown) => {
        logger.debug('[ZavorthAgentGateway] Procedural skill synthesis skipped', {
          runId: result.run.id,
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }

  private persistRun(run: UniversalAgentRun): UniversalAgentRun {
    const persisted = this.runStore.upsertRun(run, {
      expectedVersion: run.version,
    });
    if (!persisted) {
      throw new Error(`Optimistic concurrency conflict while persisting agent run ${run.id}.`);
    }
    Object.assign(run, persisted);
    this.runs.set(run.id, run);
    return run;
  }

  private persistWorkflowJob(
    job: UniversalAgentWorkflowJob,
    options: AgentWorkflowQueueUpsertOptions = {},
  ): UniversalAgentWorkflowJob | null {
    const persisted = this.workflowQueueStore.upsertJob(job, {
      ...options,
      expectedVersion: options.expectedVersion ?? job.version,
    });
    if (!persisted) {
      return null;
    }
    Object.assign(job, persisted);
    this.workflowJobs.set(job.id, job);
    return job;
  }

  private nowIso(): string {
    return this.now().toISOString();
  }

  private ensureRunTraceId(run: UniversalAgentRun): UniversalAgentRun {
    const existingTraceId = normalizeText(run.traceId);
    if (existingTraceId) {
      return {
        ...run,
        traceId: existingTraceId,
        metadata: withAgentGatewayTraceMetadata(run.metadata, existingTraceId),
      };
    }

    const traceId = resolveAgentGatewayTraceId({
      channel: run.channel || 'unknown',
      requestId: run.requestId || run.id,
      sessionId: run.sessionId || run.id,
      metadata: run.metadata,
    });

    return {
      ...run,
      traceId,
      metadata: withAgentGatewayTraceMetadata(run.metadata, traceId),
    };
  }

  private addMs(value: string, ms: number): string {
    return new Date(this.parseTime(value) + Math.max(1, ms)).toISOString();
  }

  private parseTime(value: unknown): number {
    const time = new Date(String(value || '')).getTime();
    return Number.isFinite(time) ? time : 0;
  }
}

/**
 * Bridges the canonical AgentLLM runtime onto the ILlmProvider port consumed
 * by the SemanticApprovalClassifier. The model is resolved lazily per call —
 * explicit ZAVORTH_APPROVAL_SEMANTIC_MODEL wins, then the first model of the
 * dynamic catalog — and an unresolvable model throws, which the classifier
 * converts into a fail-closed UNKNOWN (never a decision).
 */
function createApprovalSemanticLlmProvider(agentLLMRuntime: AgentLLMRuntime | null): ILlmProvider | null {
  if (!agentLLMRuntime) {
    return null;
  }
  return {
    async complete(prompt, options) {
      const configured = String(process.env.ZAVORTH_APPROVAL_SEMANTIC_MODEL || '').trim();
      const model = configured || agentLLMRuntime.listAvailableModels()[0] || null;
      if (!model) {
        throw new Error('No model available for approval semantic classification.');
      }
      const result = await agentLLMRuntime.complete(
        [{ role: 'user', content: prompt }],
        {
          model,
          temperature: options?.temperature,
          maxTokens: options?.maxTokens,
        },
      );
      return result.content;
    },
  };
}
