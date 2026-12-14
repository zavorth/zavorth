import { v4 as uuidv4 } from 'uuid';
import { LogRepository } from '../../../../shared/infrastructure/storage/LogRepository.js';
import { ToolHookPipelineService } from '../../../workspace/application/ToolHookPipelineService.js';
import { TelemetryRuntimeService } from '../../../governance/infrastructure/telemetry/TelemetryRuntimeService.js';
import { ToolRegistry } from '../../../../domain/ecosystem/tools/ToolRegistry.js';
import { PluginSdkRegistry } from '../../../../domain/ecosystem/plugin-sdk/registry.js';
import { getSharedZavorthPluginKernel } from '../../../../domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { runWithWorkspaceRoot } from '../../../../domain/ecosystem/tools/workspace/WorkspaceFsPolicy.js';
import { type AgentSecurityPolicyEngine } from '../../../../domain/security/AgentSecurityPolicyEngine.js';
import { AutoClassifier } from '../../../../domain/governance/policy/autoClassifier.js';
import { HandoffAuditor } from '../../../../domain/governance/policy/handoffAuditor.js';
import { SecuritySessionBreaker } from '../../../../domain/governance/policy/securitySessionBreaker.js';
import { UnifiedPolicyKernel } from '../../../../domain/governance/policy/unifiedPolicyKernel.js';
import { ExplicitIntentExtractor } from '../../../../domain/governance/policy/explicitIntentExtractor.js';
import {
  resolveSemanticEndpoint,
  SemanticClassifierBlockError,
  SemanticClassifierModel,
  type SemanticVerdict,
} from '../../../../domain/governance/policy/SemanticClassifierModel.js';
import type { ApprovalLease } from '../../../../domain/governance/approval-leases/ApprovalLeaseTypes.js';
import type { PolicyContext, PolicySignal } from '../../../../domain/governance/policy/policyTypes.js';
import { InnerLoopGate } from '../../../../domain/execution/loop/innerLoopGate.js';
import { ToolExecutionCircuitBreaker } from '../agent/ToolExecutionCircuitBreaker.js';
import { redactSensitiveText } from '../../../../domain/security/SensitiveDataGuard.js';
import { formatBoundedToolError } from '../../application/services/ToolErrorRedactionService.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import {
  OperatorContinuityKernel,
  decisionFromBroker,
  digestOperatorPayload,
  resultFromToolOutcome,
  type OperatorContinuityEnvelope,
} from '../../../../shared/runtime/operator/OperatorContinuityEnvelope.js';
import type { GovernanceMetricsLedger } from '../../../../domain/observability/governanceMetrics.js';

import { logger } from '../../../../logger.js';
import { ApprovalPostureResolver } from '../../../../domain/governance/posture/ApprovalPostureResolver.js';
import { GrantVaultSqliteStore } from '../../../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import type { UserModelMnemosProceduralBridgeService } from '../../../../domain/memory/user-model/UserModelMnemosProceduralBridgeService.js';
import { decideSecurityPolicy, type SecurityPolicyBrokerDecision } from '../../../../domain/security/SecurityPolicyBroker.js';
import { ToolSecurityGate, describeArgKeys } from './ToolSecurityGate.js';
import { attemptSelfHeal } from './ToolAutoDebugger.js';
import { ToolPlanResourceBoundsGate } from './ToolPlanResourceBoundsGate.js';
import { collectPathLikeArgValues } from './ToolPlanResourceBoundsGate.js';
import { DeterministicRiskSignalCombiner } from '../../../governance/infrastructure/risk-signals/DeterministicRiskSignalCombiner.js';
import { extractToolSecurityApprovalEnvelope } from '../../../../domain/security/ToolApprovalEnvelope.js';
import type { TrustedToolExecutionContext } from '../../../../domain/ecosystem/tool-runtime/types/IZavorthTool.js';
import {
  ContainedSessionRegistry,
  globalContainedSessionRegistry,
} from '../../../security/sentinel/ContainedSessionRegistry.js';
import { maskContainedText } from '../../../security/sentinel/ContainedReadFilter.js';

export {
  isSelfHealableErrorText,
  sanitizeClassNameForFileLookup,
  stripOpeningCodeFence,
  stripClosingCodeFence,
} from './ToolAutoDebugger.js';

type ToolExecutorRuntime = {
  defaultWorkspace?: string | null;
  hookPipelineService?: Pick<ToolHookPipelineService, 'run'>;
  securityPolicyEngine?: Pick<AgentSecurityPolicyEngine, 'evaluateToolInvocation'>;
  continuityKernel?: OperatorContinuityKernel;
  proceduralBridgeService?: Pick<UserModelMnemosProceduralBridgeService, 'getScopedGuidanceForTool'>;
  autoClassifier?: AutoClassifier | null;
  innerLoopGate?: InnerLoopGate | null;
  toolCircuitBreaker?: ToolExecutionCircuitBreaker | null;
  metrics?: GovernanceMetricsLedger | null;
  planResourceBoundsGate?: ToolPlanResourceBoundsGate | null;
  riskSignalCombiner?: DeterministicRiskSignalCombiner | null;
  containment?: ContainedSessionRegistry | null;
  semanticClassifier?: SemanticClassifierModel | null;
};

/**
 * ToolExecutor - Specialized executor for native TypeScript tools.
 */
export class ToolExecutor {
  private registry: ToolRegistry;
  private logRepo: LogRepository;
  private telemetryRuntime: TelemetryRuntimeService | null;
  private defaultWorkspace: string | null;
  private hookPipeline: Pick<ToolHookPipelineService, 'run'>;
  private continuityKernel: OperatorContinuityKernel;
  private proceduralBridge: Pick<UserModelMnemosProceduralBridgeService, 'getScopedGuidanceForTool'> | null;
  private readonly unifiedAuditor: HandoffAuditor;
  private readonly unifiedBreaker: SecuritySessionBreaker;
  private readonly toolCircuitBreaker: ToolExecutionCircuitBreaker;
  private readonly autoClassifier: AutoClassifier;
  private readonly innerLoopGate: InnerLoopGate;
  private readonly securityGate: ToolSecurityGate;
  private readonly planResourceBoundsGate: ToolPlanResourceBoundsGate;
  private readonly riskSignalCombiner: DeterministicRiskSignalCombiner;
  private readonly containment: ContainedSessionRegistry;
  private readonly semanticClassifier: SemanticClassifierModel;
  private readonly explicitIntentExtractor: ExplicitIntentExtractor;
  private lastContinuityEnvelope: OperatorContinuityEnvelope | null = null;

  constructor(
    registry: ToolRegistry,
    logRepo: LogRepository,
    telemetryRuntime?: TelemetryRuntimeService | null,
    runtime: ToolExecutorRuntime = {},
  ) {
    this.registry = registry;
    this.logRepo = logRepo;
    this.telemetryRuntime = telemetryRuntime || null;
    this.defaultWorkspace = this.resolveWorkspace(runtime.defaultWorkspace);
    this.hookPipeline = runtime.hookPipelineService || new ToolHookPipelineService();
    this.continuityKernel = runtime.continuityKernel || new OperatorContinuityKernel();
    this.proceduralBridge = runtime.proceduralBridgeService || null;
    this.unifiedAuditor = new HandoffAuditor();
    this.unifiedBreaker = new SecuritySessionBreaker();
    this.toolCircuitBreaker = runtime.toolCircuitBreaker || new ToolExecutionCircuitBreaker();
    this.autoClassifier = runtime.autoClassifier || new AutoClassifier({
      kernel: new UnifiedPolicyKernel({ auditor: this.unifiedAuditor, breaker: this.unifiedBreaker, metrics: runtime.metrics }),
    });
    this.innerLoopGate = runtime.innerLoopGate || new InnerLoopGate({ metrics: runtime.metrics });
    this.securityGate = new ToolSecurityGate({
      registry,
      securityPolicyEngine: runtime.securityPolicyEngine || null,
    });
    this.planResourceBoundsGate = runtime.planResourceBoundsGate || new ToolPlanResourceBoundsGate();
    this.riskSignalCombiner = runtime.riskSignalCombiner || new DeterministicRiskSignalCombiner();
    this.containment = runtime.containment || globalContainedSessionRegistry;
    this.semanticClassifier = runtime.semanticClassifier || new SemanticClassifierModel();
    this.explicitIntentExtractor = new ExplicitIntentExtractor();
  }

  public getToolCircuitBreaker(): ToolExecutionCircuitBreaker {
    return this.toolCircuitBreaker;
  }

  public getLastContinuityEnvelope(): OperatorContinuityEnvelope | null {
    return this.lastContinuityEnvelope;
  }

  /**
    * Executes a specific tool from the plan. An optional AbortSignal
    * cancels a tool already in flight: the executor races the signal
    * against the tool execution and surfaces a cancellation error.
    */
  public async executeTool(
    toolName: string,
    args: unknown,
    options?: {
      signal?: AbortSignal;
      executionContext?: {
        sessionId?: string;
        userId?: string;
        workspace?: string;
        sourceTrust?: 'trusted-user' | 'untrusted-content';
        executionMode?: string;
      };
    },
  ): Promise<string> {
    const signal = options?.signal ?? null;
    if (signal?.aborted) {
      throw new DOMException(`Tool "${toolName}" execution cancelled before dispatch.`, 'AbortError');
    }
    const input = args && typeof args === 'object' && !Array.isArray(args)
      ? args as Record<string, unknown>
      : {};
    const argMetadata = input.metadata && typeof input.metadata === 'object'
      ? input.metadata as Record<string, unknown>
      : {};
    const execCtx = options?.executionContext;
    const metadata: Record<string, unknown> = execCtx
      ? {
          ...argMetadata,
          ...(execCtx.sessionId !== undefined ? { sessionId: execCtx.sessionId } : {}),
          ...(execCtx.userId !== undefined ? { userId: execCtx.userId } : {}),
          ...(execCtx.workspace !== undefined ? { workspace: execCtx.workspace } : {}),
          ...(execCtx.sourceTrust !== undefined ? { sourceTrust: execCtx.sourceTrust } : {}),
          ...(execCtx.executionMode !== undefined ? { executionMode: execCtx.executionMode } : {}),
        }
      : argMetadata;

    let continuity = this.continuityKernel.begin({
      continuityId: String(metadata.continuityId || input.continuityId || '').trim() || undefined,
      correlation: {
        parentContinuityId: String(metadata.parentContinuityId || '').trim() || null,
        runId: String(metadata.runId || input.runId || '').trim() || null,
        sessionId: String(metadata.sessionId || input.sessionId || '').trim() || null,
        taskId: String(metadata.taskId || input.taskId || '').trim() || null,
        toolCallId: String(metadata.toolCallId || input.toolCallId || '').trim() || null,
        traceId: String(metadata.traceId || input.traceId || '').trim() || null,
      },
    });
    continuity = this.continuityKernel.recordRequest(continuity, {
      surface: 'tool-executor',
      operation: 'tool.execute',
      target: toolName,
      actorId: String(metadata.actorId || input.actorId || '').trim() || null,
      sourceSurface: String(metadata.sourceSurface || input.sourceSurface || '').trim() || null,
      argsDigest: digestOperatorPayload({
        keys: Object.keys(input).filter((key) => key !== 'metadata'),
      }),
      metadata: {
        source: 'tool-executor',
      },
    });

    if (metadata.channelUserIdAllowed === false || input.channelUserIdAllowed === false) {
      continuity = this.finalizeBlockedContinuity(continuity, {
        action: 'deny',
        allowed: false,
        rule: 'CHANNEL_USER_NOT_ALLOWED',
        reasons: ['Tool execution denied: unauthorized channel/user/group context.'],
        summary: 'Tool execution denied: unauthorized channel/user/group context.',
      });
      throw new Error('Tool execution denied: unauthorized channel/user/group context.');
    }

    const traceId = this.resolveTraceId(toolName, input);
    continuity = this.continuityKernel.correlate(continuity, { traceId });
    const workspace = this.resolveWorkspace(String(input.workspace || metadata.workspace || '') || null);
    const argKeys = describeArgKeys(input);
    const before = await this.hookPipeline.run({
      event: 'runtime.before_execute',
      workspace,
      context: {
        traceId,
        toolName,
        argKeys,
      },
    });
    if (!before.ok) {
      continuity = this.finalizeBlockedContinuity(continuity, {
        action: 'deny',
        allowed: false,
        rule: 'RUNTIME_HOOK_BLOCKED',
        reasons: ['A runtime hook blocked tool execution.'],
        summary: 'A hook blocked runtime execution for this tool.',
      });
      await this.recordTelemetry(traceId, 'tool.failed', 'blocked', {
        toolName,
        argKeys,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: 'blocked_by_hook',
        },
      });
      throw new Error('A hook blocked runtime execution for this tool.');
    }

    const tool = this.registry.getTool(toolName);

    if (!tool) {
      continuity = this.finalizeBlockedContinuity(continuity, {
        action: 'deny',
        allowed: false,
        rule: 'TOOL_MISSING',
        reasons: [`Tool "${toolName}" was not found in the registry.`],
        summary: `Tool "${toolName}" not found in the registry.`,
      });
      await this.recordTelemetry(traceId, 'tool.failed', 'tool_missing', {
        toolName,
        argKeys,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: 'tool_missing',
          argKeys,
        },
      });
      throw new Error(`Tool "${toolName}" not found in the registry.`);
    }

    // Tool-loop governance (H1/H2): evaluateCall runs on the hot pre-flight
    // path of EVERY execution. BLOCK short-circuits with a user-visible
    // reason; WARN carries a reflection prompt back to the LLM as part of the
    // tool result without blocking.
    const loopEvaluation = this.toolCircuitBreaker.evaluateCall({
      toolName,
      args: this.stripLoopDetectionPlumbing(input),
      ...(String(metadata.toolCallId || input.toolCallId || '').trim()
        ? { callId: String(metadata.toolCallId || input.toolCallId || '').trim() }
        : {}),
    });
    if (loopEvaluation.action === 'BLOCK') {
      const loopBlockMessage = [
        `Tool "${toolName}" was blocked by the tool loop breaker.`,
        loopEvaluation.reflectionPrompt || 'Adapt your approach or use an alternative tool.',
      ].join(' ');
      continuity = this.finalizeBlockedContinuity(continuity, {
        action: 'deny',
        allowed: false,
        rule: 'TOOL_LOOP_BREAKER_BLOCKED',
        reasons: [loopBlockMessage],
        summary: loopBlockMessage,
      });
      this.logRepo.log('warn', 'ToolExecutor', `Tool loop breaker blocked "${toolName}": ${loopBlockMessage}`);
      await this.recordTelemetry(traceId, 'tool.failed', 'loop_breaker_blocked', {
        toolName,
        argKeys,
        loopPatternDetected: loopEvaluation.loopPatternDetected || null,
        loopConfidenceScore: loopEvaluation.confidenceScore,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: 'loop_breaker_blocked',
          loopPatternDetected: loopEvaluation.loopPatternDetected || null,
        },
      });
      throw new Error(loopBlockMessage);
    }
    const loopWarnReflection = loopEvaluation.action === 'WARN'
      ? loopEvaluation.reflectionPrompt || null
      : null;
    if (loopWarnReflection) {
      // Reflection logged once per warn trip; it also rides the tool result.
      this.logRepo.log('warn', 'ToolExecutor', `Tool loop warning for "${toolName}": ${loopWarnReflection}`);
    }

    const circuitBreakerStatus = this.toolCircuitBreaker.check(toolName);
    if (circuitBreakerStatus.tripped) {
      continuity = this.finalizeBlockedContinuity(continuity, {
        action: 'deny',
        allowed: false,
        rule: 'TOOL_CIRCUIT_BREAKER_TRIPPED',
        reasons: [circuitBreakerStatus.reason || `Tool "${toolName}" is paused due to repeated identical errors.`],
        summary: circuitBreakerStatus.reason || `Tool "${toolName}" is paused due to repeated identical errors.`,
      });
      await this.recordTelemetry(traceId, 'tool.failed', 'circuit_breaker_tripped', {
        toolName,
        argKeys,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: 'circuit_breaker_tripped',
          argKeys,
        },
      });
      throw new Error(circuitBreakerStatus.reason || `Tool "${toolName}" circuit breaker tripped.`);
    }

    const fastReject = this.innerLoopGate.fastReject(toolName, input);
    if (fastReject) {
      continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
        ok: false,
        status: 'blocked',
        summary: this.securityGate.formatFastRejectMessage(toolName, fastReject.rule, fastReject.reasons),
        data: {
          fastRejectRule: fastReject.rule,
        },
      }));
      continuity = this.continuityKernel.finalizeReceipt(continuity, {
        receiptId: `${traceId}:fast-reject`,
      });
      this.lastContinuityEnvelope = continuity;
      await this.recordTelemetry(traceId, 'tool.failed', 'rejected_by_inner_loop', {
        toolName,
        argKeys,
        fastRejectRule: fastReject.rule,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: 'rejected_by_inner_loop',
          fastRejectRule: fastReject.rule,
        },
      });
      throw new Error([
        this.securityGate.formatFastRejectMessage(toolName, fastReject.rule, fastReject.reasons),
        fastReject.suggestion,
      ].join(' '));
    }

    const activeLeases = GrantVaultSqliteStore.findLeaseForSubjectToolWorkspace(
      String(metadata?.userId || 'current-user'),
      toolName,
      workspace || process.cwd(),
    );
    const validLeases = activeLeases.filter((l) => !l.revokedAt && (!l.expiresAt || l.expiresAt > new Date().toISOString()));
    const validLease = validLeases.length > 0 ? validLeases[0] : undefined;

    const postureEvaluation = ApprovalPostureResolver.resolve({
      toolName,
      activeLease: validLease ? {
        leaseId: validLease.leaseId,
        subjectId: validLease.subjectId,
        workspaceId: validLease.workspaceId,
        toolQualifiedName: validLease.toolQualifiedName,
        durationMs: (validLease.expiresAt ? new Date(validLease.expiresAt).getTime() : Date.now() + 1800000) - new Date(validLease.createdAt).getTime(),
        expiresAt: validLease.expiresAt,
      } : null,
      currentTimeIso: new Date().toISOString(),
    });

    if (postureEvaluation.decision === 'blocked') {
      const blockMsg = `Tool "${toolName}" was blocked by ApprovalPostureResolver [${postureEvaluation.source}]: ${postureEvaluation.reason}`;
      await this.recordTelemetry(traceId, 'tool.failed', 'blocked_by_approval_posture', {
        toolName,
        postureSource: postureEvaluation.source,
        postureReason: postureEvaluation.reason,
      });
      throw new Error(blockMsg);
    }

    // A valid, non-revoked lease that the posture resolver accepted as the
    // authorization source already carries the user confirmation for this
    // subject/tool/workspace, so the per-call approval envelope is redundant.
    // The lease OBJECT is kept alongside the id: endpoint-scoped semantic
    // asks (security audit fix) must additionally verify that the operator
    // actually approved the exact destination being asked about.
    const authorizedLease =
      validLease
        && postureEvaluation.decision === 'allow'
        && postureEvaluation.source === 'user_lease'
        ? validLease
        : null;
    const authorizedLeaseId = authorizedLease ? authorizedLease.leaseId : null;

    const securityDecision = this.securityGate.evaluateSecurityPolicy(toolName, input, metadata, workspace);

    // Plan resource bounds (ADR C): call-a-call containment against the
    // signed bounds of the approval envelope. The tiniest deviation from
    // the approved globs/capabilities/quota fails closed immediately,
    // records a drift proof event and emits a specific approval card.
    const planResourceBoundsDecision = this.planResourceBoundsGate.authorizeCall({
      toolName,
      args: input,
      metadata,
      capabilityTags: securityDecision.capabilities,
    });
    if (!planResourceBoundsDecision.ok) {
      const boundsMessage = `Tool "${toolName}" was blocked by the plan resource bounds gate: ${planResourceBoundsDecision.reason}.`;
      continuity = this.finalizeBlockedContinuity(continuity, {
        action: 'deny',
        allowed: false,
        rule: 'PLAN_RESOURCE_BOUNDS_VIOLATION',
        reasons: [boundsMessage],
        summary: boundsMessage,
      });
      await this.recordTelemetry(traceId, 'tool.failed', 'blocked_by_plan_resource_bounds', {
        toolName,
        argKeys,
        planBoundsRule: planResourceBoundsDecision.reason,
      });
      throw new Error(boundsMessage);
    }

 // Deterministic risk signals: deny-only safety net over the
    // injected signal providers. Any single deny fails closed immediately;
    // abstention leaves the legacy broker flow in charge (never relaxes).
    const envelopeAttached = extractToolSecurityApprovalEnvelope(input, metadata) !== null;
    const riskSignalVerdict = this.riskSignalCombiner.combine({
      toolName,
      capabilityTags: securityDecision.capabilities,
      workspaceRoot: workspace,
      targetPaths: collectPathLikeArgValues(input),
      sessionId: String(metadata.sessionId || input.sessionId || '').trim() || null,
      lineage: null,
      mandateTags: null,
      hasExplicitApproval: authorizedLeaseId !== null || envelopeAttached,
    });
    if (riskSignalVerdict.decision === 'deny') {
      const riskMessage = `Tool "${toolName}" was blocked by deterministic risk signals: ${riskSignalVerdict.reasons.join('; ')}.`;
      continuity = this.finalizeBlockedContinuity(continuity, {
        action: 'deny',
        allowed: false,
        rule: 'RISK_SIGNAL_DENIAL',
        reasons: [riskMessage],
        summary: riskMessage,
      });
      await this.recordTelemetry(traceId, 'tool.failed', 'blocked_by_risk_signals', {
        toolName,
        argKeys,
        riskSignalReasons: riskSignalVerdict.reasons,
      });
      throw new Error(riskMessage);
    }

    const securityBrokerDecision = this.securityGate.evaluateSecurityPolicyBroker(
      toolName,
      input,
      metadata,
      workspace,
      securityDecision,
      authorizedLeaseId,
    );
    if (authorizedLeaseId && securityBrokerDecision.rule === 'LEASE_AUTHORIZED_ALLOW') {
      logger.info('Security policy confirmation satisfied by active approval lease', {
        toolName,
        leaseId: authorizedLeaseId,
        policyBrokerAction: securityBrokerDecision.action,
        policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
      });
    }
    const unifiedEvaluation = this.autoClassifier.classify({
      toolName,
      operation: 'execute',
      target: this.securityGate.resolveUnifiedTarget(input),
      workspace,
      sourceTrust: this.securityGate.resolveInputTrust(input, metadata),
      userText: this.securityGate.resolveUnifiedUserText(input, metadata),
      argKeys,
      capabilities: securityDecision.capabilities,
    });
    continuity = this.continuityKernel.attachDecision(
      continuity,
      decisionFromBroker(securityBrokerDecision),
    );
    if (!securityBrokerDecision.allowed) {
      continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
        ok: false,
        status: securityBrokerDecision.requiresUserConfirmation ? 'approval_required' : 'blocked',
        summary: this.securityGate.formatSecurityBlockMessage(securityDecision, securityBrokerDecision),
        data: {
          policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
          securityRule: securityDecision.rule,
        },
      }));
      continuity = this.continuityKernel.finalizeReceipt(continuity, {
        receiptId: securityBrokerDecision.receipt.receiptId,
      });
      this.lastContinuityEnvelope = continuity;
      await this.recordTelemetry(traceId, 'tool.failed', 'blocked_by_security_policy', {
        toolName,
        argKeys,
        securityRule: securityDecision.rule,
        securityRisk: securityDecision.risk,
        securityAction: securityDecision.action,
        securityCapabilities: securityDecision.capabilities,
        policyBrokerAction: securityBrokerDecision.action,
        policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: 'blocked_by_security_policy',
          securityRule: securityDecision.rule,
          securityRisk: securityDecision.risk,
          securityAction: securityDecision.action,
          policyBrokerAction: securityBrokerDecision.action,
          policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
        },
      });
      throw new Error(this.securityGate.formatSecurityBlockMessage(securityDecision, securityBrokerDecision));
    }
    if (unifiedEvaluation.decision.decision === 'hard_deny' || unifiedEvaluation.suspended) {
      continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
        ok: false,
        status: 'blocked',
        summary: this.securityGate.formatUnifiedBlockMessage(toolName, unifiedEvaluation.decision.rule, unifiedEvaluation.decision.reasons, unifiedEvaluation.receipt.receiptId),
        data: {
          policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
          unifiedReceiptId: unifiedEvaluation.receipt.receiptId,
          unifiedRule: unifiedEvaluation.decision.rule,
        },
      }));
      continuity = this.continuityKernel.finalizeReceipt(continuity, {
        receiptId: unifiedEvaluation.receipt.receiptId,
      });
      this.lastContinuityEnvelope = continuity;
      await this.recordTelemetry(traceId, 'tool.failed', 'blocked_by_unified_policy', {
        toolName,
        argKeys,
        unifiedRule: unifiedEvaluation.decision.rule,
        unifiedReceiptId: unifiedEvaluation.receipt.receiptId,
        suspended: unifiedEvaluation.suspended,
        policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: unifiedEvaluation.suspended ? 'suspended_by_session_breaker' : 'blocked_by_unified_policy',
          unifiedRule: unifiedEvaluation.decision.rule,
          unifiedReceiptId: unifiedEvaluation.receipt.receiptId,
        },
      });
      throw new Error(this.securityGate.formatUnifiedBlockMessage(toolName, unifiedEvaluation.decision.rule, unifiedEvaluation.decision.reasons, unifiedEvaluation.receipt.receiptId));
    }

    const sensitiveDataFindings = this.securityGate.evaluateSensitiveDataPolicy(input, securityDecision);
    if (sensitiveDataFindings.length > 0) {
      const sensitiveDataBrokerDecision = decideSecurityPolicy({
        surface: 'tool',
        operation: 'sensitive_data_egress',
        target: toolName,
        workspace,
        blocked: true,
        risk: 'forbidden',
        rule: 'RAW_SECRET_EGRESS_BLOCKED',
        reasons: [
          'Raw sensitive values were passed to a tool capable of external egress.',
          ...sensitiveDataFindings.slice(0, 5).map((finding) => `${finding.kind} in ${finding.path}.`),
        ],
      });
      continuity = this.continuityKernel.attachDecision(
        continuity,
        decisionFromBroker(sensitiveDataBrokerDecision),
      );
      continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
        ok: false,
        status: 'blocked',
        summary: this.securityGate.formatSensitiveDataBlockMessage(
          toolName,
          sensitiveDataFindings,
          sensitiveDataBrokerDecision,
        ),
        data: {
          policyBrokerReceiptId: sensitiveDataBrokerDecision.receipt.receiptId,
          findingCount: sensitiveDataFindings.length,
        },
      }));
      continuity = this.continuityKernel.finalizeReceipt(continuity, {
        receiptId: sensitiveDataBrokerDecision.receipt.receiptId,
      });
      this.lastContinuityEnvelope = continuity;
      await this.recordTelemetry(traceId, 'tool.failed', 'blocked_by_sensitive_data_policy', {
        toolName,
        argKeys,
        securityRule: 'RAW_SECRET_EGRESS_BLOCKED',
        findingCount: sensitiveDataFindings.length,
        findings: sensitiveDataFindings,
        policyBrokerAction: sensitiveDataBrokerDecision.action,
        policyBrokerReceiptId: sensitiveDataBrokerDecision.receipt.receiptId,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: 'blocked_by_sensitive_data_policy',
          securityRule: 'RAW_SECRET_EGRESS_BLOCKED',
          findingCount: sensitiveDataFindings.length,
          policyBrokerAction: sensitiveDataBrokerDecision.action,
          policyBrokerReceiptId: sensitiveDataBrokerDecision.receipt.receiptId,
        },
      });
      throw new Error(this.securityGate.formatSensitiveDataBlockMessage(
        toolName,
        sensitiveDataFindings,
        sensitiveDataBrokerDecision,
      ));
    }

    // Semantic pre-execution judge (second model, fail-closed). It sits
    // ABOVE the deterministic gates: when the unified kernel allows or
    // defers, the semantic classifier re-reviews the same structured
    // context before the tool executes — through the optional LLM-backed
    // delegate when one is configured, with the sync structured judge as
    // the deterministic floor underneath. `deny` blocks with a typed
    // error; `ask` reuses the existing approval lease flow (a valid,
    // accepted lease satisfies it — and, when the ask is endpoint-
    // scoped, only a lease the operator scoped to that exact endpoint
    // does); `allow` and null let the kernel decision stand. A judge
    // error, LLM failure, or timeout can never allow.
    const kernelDecision = unifiedEvaluation.decision.decision;
    if (kernelDecision === 'allow' || kernelDecision === 'defer') {
      const semanticContext: PolicyContext = {
        toolName,
        operation: 'execute',
        target: this.securityGate.resolveUnifiedTarget(input),
        workspace,
        sourceTrust: this.securityGate.resolveInputTrust(input, metadata),
        userText: this.securityGate.resolveUnifiedUserText(input, metadata),
        argKeys,
        capabilities: securityDecision.capabilities,
        sessionId: String(metadata.sessionId || input.sessionId || '').trim() || undefined,
      };
      const semanticVerdict = await this.consultSemanticClassifier(
        semanticContext,
        unifiedEvaluation.receipt.detectors,
      );
      if (semanticVerdict?.decision === 'deny') {
        const semanticBlockMessage = [
          `Tool "${toolName}" was blocked by the semantic classifier before execution.`,
          `Rule: ${semanticVerdict.rule}.`,
          `Reasons: ${semanticVerdict.reasons.slice(0, 3).join(' ')}`,
        ].join(' ');
        continuity = this.finalizeBlockedContinuity(continuity, {
          action: 'deny',
          allowed: false,
          rule: 'SEMANTIC_CLASSIFIER_DENY',
          reasons: semanticVerdict.reasons.slice(0, 5),
          summary: semanticBlockMessage,
        });
        await this.recordTelemetry(traceId, 'tool.failed', 'blocked_by_semantic_classifier', {
          toolName,
          argKeys,
          semanticRule: semanticVerdict.rule,
          semanticReasons: semanticVerdict.reasons,
          semanticConfidence: semanticVerdict.confidence,
        });
        await this.hookPipeline.run({
          event: 'runtime.exec_failed',
          workspace,
          context: {
            traceId,
            toolName,
            reason: 'blocked_by_semantic_classifier',
            semanticRule: semanticVerdict.rule,
          },
        });
        throw new SemanticClassifierBlockError(
          'SEMANTIC_CLASSIFIER_DENY',
          semanticVerdict.rule,
          semanticVerdict.reasons,
          semanticBlockMessage,
        );
      }
      if (semanticVerdict?.decision === 'ask') {
        // Endpoint-scoped semantic ask (security audit fix): the ask's
        // endpoint is sourced exclusively from the structured
        // PolicyContext `target` field via the standard URL parser —
        // never from user text, never through a regex. A lease only
        // satisfies an endpoint-scoped ask when the operator actually
        // approved that exact endpoint; an endpoint-less lease (the
        // operator approved something vaguer) and a lease scoped to a
        // different endpoint both fail closed to approval.
        const semanticAskEndpoint = resolveSemanticEndpoint(semanticContext.target);
        const semanticAskLease = this.resolveSemanticAskLease({
          askEndpoint: semanticAskEndpoint,
          authorizedLease,
          validLeases,
        });
        if (semanticAskLease) {
          // Reuse the existing approval system: a valid, accepted lease
          // scoped to exactly what the operator approved carries the
          // confirmation for this call.
          logger.info('Semantic classifier ask satisfied by active approval lease', {
            toolName,
            leaseId: semanticAskLease.leaseId,
            semanticRule: semanticVerdict.rule,
            ...(semanticAskEndpoint ? { semanticAskEndpoint } : {}),
          });
        } else {
          const semanticApprovalMessage = [
            `Tool "${toolName}" requires operator approval before execution (semantic classifier).`,
            `Rule: ${semanticVerdict.rule}.`,
            `Reasons: ${semanticVerdict.reasons.slice(0, 3).join(' ')}`,
            ...(semanticAskEndpoint ? [`Endpoint scope: ${semanticAskEndpoint}.`] : []),
            'Grant an approval lease for this tool and workspace to proceed.',
          ].join(' ');
          continuity = this.continuityKernel.attachDecision(continuity, {
            source: 'semantic-classifier',
            action: 'ask',
            allowed: false,
            rule: 'SEMANTIC_CLASSIFIER_APPROVAL_REQUIRED',
            reasons: semanticVerdict.reasons.slice(0, 5),
          });
          continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
            ok: false,
            status: 'approval_required',
            summary: semanticApprovalMessage,
            data: {
              semanticRule: semanticVerdict.rule,
              ...(semanticAskEndpoint ? { semanticAskEndpoint } : {}),
            },
          }));
          continuity = this.continuityKernel.finalizeReceipt(continuity, {});
          this.lastContinuityEnvelope = continuity;
          await this.recordTelemetry(traceId, 'tool.failed', 'semantic_approval_required', {
            toolName,
            argKeys,
            semanticRule: semanticVerdict.rule,
            semanticReasons: semanticVerdict.reasons,
            semanticConfidence: semanticVerdict.confidence,
            ...(semanticAskEndpoint ? { semanticAskEndpoint } : {}),
            ...(authorizedLease ? { semanticLeaseEndpointMismatch: true } : {}),
          });
          await this.hookPipeline.run({
            event: 'runtime.exec_failed',
            workspace,
            context: {
              traceId,
              toolName,
              reason: 'semantic_approval_required',
              semanticRule: semanticVerdict.rule,
              ...(semanticAskEndpoint ? { semanticAskEndpoint } : {}),
            },
          });
          throw new SemanticClassifierBlockError(
            'SEMANTIC_CLASSIFIER_APPROVAL_REQUIRED',
            semanticVerdict.rule,
            semanticVerdict.reasons,
            semanticApprovalMessage,
          );
        }
      }
    }

    this.logRepo.log('info', 'ToolExecutor', `Executing tool: ${toolName}`);

    let scopedProceduralGuidance: string[] = [];
    if (this.proceduralBridge) {
      try {
        scopedProceduralGuidance = await this.proceduralBridge.getScopedGuidanceForTool(toolName);
        if (scopedProceduralGuidance.length > 0) {
          this.logRepo.log(
            'info',
            'ToolExecutor',
            `Applied ${scopedProceduralGuidance.length} scoped procedural rule(s) for ${toolName}`,
          );
        }
      } catch (err: unknown) {
        logger.warn('Failed to retrieve scoped procedural guidance, proceeding without it (fail-open)', {
          toolName,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    let effectiveInput = scopedProceduralGuidance.length > 0
      ? {
          ...input,
          metadata: {
            ...metadata,
            proceduralGuidance: scopedProceduralGuidance,
          },
        }
      : input;

    await this.recordTelemetry(traceId, 'tool.started', 'running', {
      toolName,
      argKeys,
      scopedProceduralRulesCount: scopedProceduralGuidance.length,
      securityRule: securityDecision.rule,
      securityRisk: securityDecision.risk,
      securityAction: securityDecision.action,
      securityCapabilities: securityDecision.capabilities,
      policyBrokerAction: securityBrokerDecision.action,
      policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
      ...(authorizedLeaseId ? { approvalLeaseId: authorizedLeaseId } : {}),
      operatorContinuity: this.continuityKernel.toPublicView(continuity),
    });

    const beforeTool = await this.hookPipeline.run({
      event: 'tool.before_execute',
      workspace,
      context: {
        traceId,
        toolName,
        input: effectiveInput,
      },
    });
    if (!beforeTool.ok) {
      const vetoMsg = beforeTool.vetoReason || 'Execution vetoed by tool.before_execute hook.';
      continuity = this.finalizeBlockedContinuity(continuity, {
        action: 'deny',
        allowed: false,
        rule: 'TOOL_HOOK_VETOED',
        reasons: [vetoMsg],
        summary: vetoMsg,
      });
      await this.recordTelemetry(traceId, 'tool.failed', 'vetoed', {
        toolName,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });

      if (beforeTool.fatalAbort === true) {
        throw new Error(`Tool execution for "${toolName}" was vetoed: ${vetoMsg}`);
      }

      continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
        ok: false,
        status: 'vetoed',
        summary: `[VETOED BY MOD]: ${vetoMsg}`,
        data: {
          policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
          vetoReason: vetoMsg,
          vetoedByHook: true,
        },
      }));
      continuity = this.continuityKernel.finalizeReceipt(continuity, {
        receiptId: securityBrokerDecision.receipt.receiptId,
      });
      this.lastContinuityEnvelope = continuity;

      return `[VETOED BY MOD]: ${vetoMsg}. Adjust your parameters, choose an alternative approach, or inform the user.`;
    }

    if (beforeTool.context?.input && typeof beforeTool.context.input === 'object') {
      effectiveInput = beforeTool.context.input as Record<string, unknown>;
    }

    const pluginKernel = getSharedZavorthPluginKernel();
    try {
      const kernelBail = await pluginKernel.runBail<
        { tool: string; input: Record<string, unknown>; workspace: string | null },
        { allowed?: boolean; reason?: string }
      >('tools/pre-execute', { tool: toolName, input: effectiveInput, workspace });
      if (kernelBail?.allowed === false) {
        const vetoReason = kernelBail.reason || 'Blocked by plugin kernel hook.';
        await this.recordTelemetry(traceId, 'tool.failed', 'vetoed', {
          toolName,
          operatorContinuity: this.continuityKernel.toPublicView(continuity),
        });
        continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
          ok: false,
          status: 'vetoed',
          summary: `[VETOED BY PLUGIN KERNEL]: ${vetoReason}`,
          data: {
            policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
            vetoReason,
            vetoedByKernel: true,
          },
        }));
        continuity = this.continuityKernel.finalizeReceipt(continuity, {
          receiptId: securityBrokerDecision.receipt.receiptId,
        });
        this.lastContinuityEnvelope = continuity;
        return `[VETOED BY PLUGIN KERNEL]: ${vetoReason}`;
      }

      const kernelPre = await pluginKernel.runWaterfall<{ tool: string; input: Record<string, unknown> }>(
        'tools/pre-execute',
        { tool: toolName, input: effectiveInput },
      );
      if (kernelPre?.input && typeof kernelPre.input === 'object') {
        effectiveInput = kernelPre.input;
      }
    } catch (kernelPreErr: unknown) {
      logger.warn(`[ToolExecutor] Plugin kernel pre-execute hook error on tool "${toolName}"`, {
        error: kernelPreErr instanceof Error ? kernelPreErr.message : String(kernelPreErr),
      });
    }

    // Trusted execution context: the acting identity comes from invocation
    // metadata ONLY — never from `input.actorId`, which a model can spoof.
    // A blank or non-string metadata.actorId is the operator path (null).
    const trustedExecutionContext: TrustedToolExecutionContext = {
      actorId:
        typeof metadata.actorId === 'string' && metadata.actorId.trim().length > 0
          ? metadata.actorId.trim()
          : null,
    };

    try {
      const execution = runWithWorkspaceRoot(workspace, () => tool.execute(effectiveInput, trustedExecutionContext));
      const result = await raceToolAbort(execution, signal, toolName);
      let finalResult = result;
      try {
        finalResult = await PluginSdkRegistry.getInstance().executeWaterfall<string>(
          async (hook, current) => {
            if (typeof hook.onTransformToolResult === 'function') {
              return await hook.onTransformToolResult(current, { toolName });
            }
            return current;
          },
          result,
        );
        const kernelPost = await pluginKernel.runWaterfall<{ tool: string; output: string }>(
          'tools/post-execute',
          { tool: toolName, output: finalResult },
        );
        if (typeof kernelPost?.output === 'string') {
          finalResult = kernelPost.output;
        }
      } catch (waterfallErr: unknown) {
        logger.warn(`[ToolExecutor] Plugin waterfall hook error on tool "${toolName}"`, {
          error: waterfallErr instanceof Error ? waterfallErr.message : String(waterfallErr),
        });
      }

 // Contained sessions: mask secrets before the result
      // fans out to receipts, telemetry, hooks and the agent loop, so a
      // contained agent can never leak credentials through a tool return.
      finalResult = this.maskResultForContainment(finalResult, input, metadata, workspace);

      continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
        ok: true,
        status: 'applied',
        summary: `Tool ${toolName} executed successfully.`,
        output: finalResult,
        data: {
          policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
          resultLength: String(finalResult || '').length,
        },
      }));
      continuity = this.continuityKernel.finalizeReceipt(continuity, {
        receiptId: securityBrokerDecision.receipt.receiptId,
      });
      this.lastContinuityEnvelope = continuity;
      await this.recordTelemetry(traceId, 'tool.completed', 'success', {
        toolName,
        resultLength: String(finalResult || '').length,
        policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.after_execute',
        workspace,
        context: {
          traceId,
          toolName,
          resultLength: String(finalResult || '').length,
        },
      });
      const afterTool = await this.hookPipeline.run({
        event: 'tool.after_execute',
        workspace,
        context: {
          traceId,
          toolName,
          result: finalResult,
          resultLength: String(finalResult || '').length,
        },
      });
      if (afterTool.context && typeof afterTool.context.result === 'string') {
        finalResult = afterTool.context.result;
      }
      this.toolCircuitBreaker.recordSuccess(toolName);
      return this.appendLoopAdvisory(finalResult, loopWarnReflection);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      try {
        const healed = await attemptSelfHeal({
          toolName,
          tool,
          args: input,
          error,
          logRepo: this.logRepo,
          registry: this.registry,
          continuityKernel: this.continuityKernel,
          continuity,
          securityBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
          traceId,
          workspace,
          hookPipeline: this.hookPipeline,
          recordTelemetry: (telemetryTraceId, eventType, status, payload) =>
            this.recordTelemetry(telemetryTraceId, eventType, status, payload),
        });
        if (healed) {
          continuity = healed.continuity;
          this.lastContinuityEnvelope = continuity;
          this.toolCircuitBreaker.recordSuccess(toolName);
          return this.appendLoopAdvisory(healed.healedResult, loopWarnReflection);
        }
      } catch (healError: unknown) {
        const healErr = asErrorLike(healError);
        this.logRepo.log('error', 'ToolExecutor', `Auto-Debugger self-healing failed: ${healErr.stack || healErr.message}`);
      }

      const failureRecord = this.toolCircuitBreaker.recordFailure(toolName, error);
      const rawErrorMessage = formatBoundedToolError(redactSensitiveText(err.message || String(error)));
      const message = [
        failureRecord.tripped
          ? `[CIRCUIT BREAKER TRIPPED] Tool "${toolName}" failed ${failureRecord.consecutiveCount} consecutive times with identical error: "${rawErrorMessage}". Task paused to prevent token burn.`
          : rawErrorMessage,
        ...(loopWarnReflection
          ? [`[Tool Loop Advisory] ${loopWarnReflection}`]
          : []),
      ].join('\n\n');

      continuity = this.continuityKernel.attachResult(continuity, resultFromToolOutcome({
        ok: false,
        status: 'failed',
        summary: message,
        data: {
          policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
          consecutiveToolFailures: failureRecord.consecutiveCount,
          circuitBreakerTripped: failureRecord.tripped,
        },
      }));
      continuity = this.continuityKernel.finalizeReceipt(continuity, {
        receiptId: securityBrokerDecision.receipt.receiptId,
      });
      this.lastContinuityEnvelope = continuity;
      this.logRepo.log('error', 'ToolExecutor', `Tool ${toolName} failed: ${message}`);
      await this.recordTelemetry(traceId, 'tool.failed', failureRecord.tripped ? 'circuit_breaker_tripped' : 'failed', {
        toolName,
        errorMessage: message,
        consecutiveToolFailures: failureRecord.consecutiveCount,
        circuitBreakerTripped: failureRecord.tripped,
        policyBrokerReceiptId: securityBrokerDecision.receipt.receiptId,
        operatorContinuity: this.continuityKernel.toPublicView(continuity),
      });
      await this.hookPipeline.run({
        event: 'runtime.exec_failed',
        workspace,
        context: {
          traceId,
          toolName,
          reason: failureRecord.tripped ? 'circuit_breaker_tripped' : 'tool_execution_failed',
          errorMessage: message,
        },
      });
      if (failureRecord.tripped) {
        throw new Error(message);
      }
      if (loopWarnReflection) {
        // Surface the loop advisory on the tool-result-shaped error the agent
        // loop feeds back to the model, preserving the original cause.
        const warnedError = new Error(message);
        (warnedError as Error & { cause?: unknown }).cause = error;
        throw warnedError;
      }
      throw error;
    }
  }

  /**
   * Masks secrets in a tool result delivered while the session is
   * contained. Clean sessions pay one registry lookup and keep the
   * original text untouched.
   */
  private maskResultForContainment(
    result: string,
    input: Record<string, unknown>,
    metadata: Record<string, unknown>,
    workspace: string | null,
  ): string {
    const sessionId = String(metadata.sessionId || input.sessionId || '').trim() || null;
    if (!this.containment.isRestricted({ sessionId, workspaceId: workspace })) {
      return result;
    }
    return maskContainedText(result);
  }

  /**
   * Fail-closed wrapper around the semantic pre-execution judge. The
   * model already converts judge errors, deadline overruns, and LLM
   * judge failures into explicit ask verdicts; this guard also converts
   * any residual throw (e.g. a malformed context failing boundary
   * validation) into ask so a broken classifier can never silently
   * allow a tool. The consult is async: judgeSemanticAsync consults the
   * optional LLM-backed delegate above the sync structured judge.
   */
  /**
   * Resolves the approval lease that satisfies a semantic ask (security
   * audit fix). Without an ask endpoint the lease keeps today's
   * tool+workspace scope. An endpoint-scoped ask is satisfied ONLY by a
   * lease the operator explicitly scoped to that exact endpoint
   * (fail-closed string equality on the canonical endpoint identity):
   * an endpoint-less lease — the operator approved something vaguer
   * than what is being asked now — and a lease scoped to a different
   * endpoint both fail closed to approval. When the posture-accepted
   * lease does not match, a different active lease the operator
   * explicitly scoped to the asked endpoint still carries the required
   * confirmation (all candidates share subject/tool/workspace, so the
   * posture acceptance transfers; validity — not revoked, not expired —
   * was already verified for every candidate).
   */
  private resolveSemanticAskLease(input: {
    askEndpoint: string | null;
    authorizedLease: ApprovalLease | null;
    validLeases: readonly ApprovalLease[];
  }): ApprovalLease | null {
    const { askEndpoint, authorizedLease, validLeases } = input;
    if (!authorizedLease) {
      return null;
    }
    if (askEndpoint === null) {
      return authorizedLease;
    }
    if (authorizedLease.endpoint === askEndpoint) {
      return authorizedLease;
    }
    return validLeases.find((lease) => lease.endpoint === askEndpoint) ?? null;
  }

  private async consultSemanticClassifier(
    context: PolicyContext,
    signals: PolicySignal[],
  ): Promise<SemanticVerdict | null> {
    const intent = this.explicitIntentExtractor.extract(context.userText || '');
    try {
      return await this.semanticClassifier.judgeSemanticAsync(context, intent, signals);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logRepo.log(
        'warn',
        'ToolExecutor',
        `Semantic classifier failed for "${context.toolName}"; failing closed to ask: ${errorMessage}`,
      );
      return {
        decision: 'ask',
        rule: 'semantic/judge-unavailable',
        reasons: [
          'Semantic classifier failed before returning a verdict; failing closed to ask.',
          `Classifier error: ${errorMessage.trim().slice(0, 400)}`,
        ],
        confidence: 1,
      };
    }
  }

  /**
   * Appends the tool-loop reflection advisory to the tool result string. The
    * agent loop wraps this string as the tool response message, so the WARN
    * reflection reaches the LLM in tool-result shape.
    */
  private appendLoopAdvisory(result: string, loopWarnReflection: string | null): string {
    if (!loopWarnReflection) {
      return result;
    }
    return `${result}\n\n[Tool Loop Advisory] ${loopWarnReflection}`;
  }

  /**
    * Drops executor-internal plumbing keys (continuity metadata) from the args
    * used for loop detection so per-call correlation ids do not mask real
    * identical-repeat loops.
    */
  private stripLoopDetectionPlumbing(input: Record<string, unknown>): Record<string, unknown> {
    if (!('metadata' in input)) {
      return input;
    }
    const { metadata: _metadata, ...loopArgs } = input;
    return loopArgs;
  }

  private finalizeBlockedContinuity(
    envelope: OperatorContinuityEnvelope,
    input: {
      action: string;
      allowed: boolean;
      rule: string;
      reasons: string[];
      summary: string;
      brokerReceiptId?: string;
    },
  ): OperatorContinuityEnvelope {
    let next = this.continuityKernel.attachDecision(envelope, {
      source: 'security-policy-broker',
      action: input.action,
      allowed: input.allowed,
      rule: input.rule,
      reasons: input.reasons,
    });
    next = this.continuityKernel.attachResult(next, resultFromToolOutcome({
      ok: false,
      status: 'blocked',
      summary: input.summary,
      ...(input.brokerReceiptId
        ? { data: { policyBrokerReceiptId: input.brokerReceiptId } }
        : {}),
    }));
    next = this.continuityKernel.finalizeReceipt(next, {
      ...(input.brokerReceiptId ? { receiptId: input.brokerReceiptId } : {}),
    });
    this.lastContinuityEnvelope = next;
    return next;
  }

  private resolveTraceId(toolName: string, args: Record<string, unknown>): string {
    const metadata = args.metadata && typeof args.metadata === 'object'
      ? args.metadata as Record<string, unknown>
      : {};
    const candidates = [
      args.traceId,
      args.trace_id,
      metadata.traceId,
      metadata.trace_id,
      args.taskId ? `task:${String(args.taskId)}` : null,
      args.task_id ? `task:${String(args.task_id)}` : null,
    ];

    for (const candidate of candidates) {
      const normalized = String(candidate || '').trim();
      if (normalized) {
        return normalized;
      }
    }

    return `tool:${toolName}:${uuidv4()}`;
  }

  private resolveWorkspace(value: string | null | undefined): string | null {
    const normalized = String(value || '').trim();
    if (normalized) {
      return normalized;
    }
    return this.defaultWorkspace || process.cwd();
  }

  private async recordTelemetry(
    traceId: string,
    eventType: string,
    status: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    if (!this.telemetryRuntime) {
      return;
    }

    try {
      await this.telemetryRuntime.record({
        traceId,
        source: 'tool-executor',
        eventType,
        status,
        payload,
      });
    } catch (error: unknown) {
      // Telemetry is best-effort and must never break tool execution, but a
      // dropped record is never silent: surface it (typed context, warn level)
      // so the observability gap stays auditable.
      logger.warn('[ToolExecutor] Telemetry record failed; tool execution continues.', {
        traceId,
        eventType,
        status,
        toolName: typeof payload.toolName === 'string' ? payload.toolName : null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

function raceToolAbort(execution: Promise<string>, signal: AbortSignal | null, toolName: string): Promise<string> {
  if (!signal) {
    return execution;
  }
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      reject(new DOMException(`Tool "${toolName}" execution cancelled while in flight.`, 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    execution.then(
      (value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}
