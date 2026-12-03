/**
 * Subagent spawn actions.
 *
 * Owns the governed spawn flow (single and batch): risk classification, depth
 * and child budgets, Policy Broker evaluation, live worker execution and the
 * session/run/receipt bookkeeping for spawned subagent runs.
 */

import {
  type ZavorthSubagentRuntimeSnapshot,
  type ZavorthSubagentRuntimeStatus,
  type ZavorthSubagentRuntimeSession,
  type ZavorthSubagentRuntimeRun,
} from '../../../../contracts/runtime/ZavorthSubagentRuntimeContract.js';
import { normalizeAutoInvocation } from '../../application/ZavorthSubagentRuntimeTelemetrySupport.js';
import { buildSubagentIdentity } from '../../application/ZavorthSubagentIdentityService.js';
import {
  pickSubagentProfiles,
  maybeExecuteLiveWorkers as maybeExecuteLiveWorkersHelper,
  buildSubagentReceipt as buildSubagentReceiptHelper,
} from '../ZavorthSubagentReceiptBuilder.js';
import { SubagentDepthGate } from '../../../execution/infrastructure/agent/subagents/SubagentDepthGate.js';
import {
  compareSubagentRunsByActivity,
} from '../../application/ZavorthSubagentRuntimeStateSelectors.js';
import {
  buildPolicyReasons,
  buildRuntimeOutput,
  classifyRisk,
  firstLine,
  normalizeChannel,
  normalizeMode,
  normalizeNullable,
  normalizeRoleMode,
  normalizeSourceSurface,
  normalizeTasks,
  normalizeText,
  resolveExecutionMode,
  stableId,
} from '../ZavorthSubagentRuntimeHelpers.js';
import type { SubagentRuntimeActionContext, ZavorthSubagentRuntimeCommandInput } from './SubagentRuntimeTypes.js';

export async function executeSubagentSpawn(
  ctx: SubagentRuntimeActionContext,
  input: ZavorthSubagentRuntimeCommandInput,
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const generatedAt = ctx.now().toISOString();
  const task = normalizeText(input.task || input.message, 'Inspect runtime state safely.');
  const autoInvocation = normalizeAutoInvocation(input.autoInvocation, generatedAt);
  const mode = normalizeMode(input.mode);
  const executionMode = resolveExecutionMode(input);
  const roleMode = normalizeRoleMode(input.roleMode, state.dynamicConfig.settings.defaultRoleMode);
  const sourceSurface = normalizeSourceSurface(input.sourceSurface, mode);
  const channel = normalizeChannel(input.channel);
  const actorId = normalizeNullable(input.actorId);
  // Structured flag only — free-text keywords never unlock spawn (LLM/tools decide).
  const requestedExplicitly = input.explicitSubagents === true;
  const risk = classifyRisk(task, mode, {
    riskHints: input.riskHints || null,
    requestedExplicitly,
  });
  const limits = ctx.stateSupport.resolveLimits(input, state.dynamicConfig.settings);
  const depth = ctx.stateSupport.resolveDepth(state, input.parentRunId);
  const childCount = state.runs.filter((run) => run.parentRunId === normalizeNullable(input.parentRunId)).length;
  // Single depth owner: the gate counts the child being spawned (parent + 1),
  // so maxDepth maps to maxSpawnDepth + 1 for identical budget semantics.
  const depthDecision = new SubagentDepthGate({ maxDepth: limits.maxSpawnDepth + 1 }).evaluate(depth);
  const blockedByDepth = depthDecision.status === 'depth_exceeded' || childCount >= limits.maxChildren;
  const parentRun = ctx.stateSupport.findRun(state, input.parentRunId);
  const blockedByLeafRole = Boolean(
    normalizeNullable(input.parentRunId) && (roleMode === 'leaf' || parentRun?.roleMode === 'leaf'),
  );
  const approvalId = normalizeNullable(input.approvalId);
  const approvalRequired = risk.requiresApproval && !approvalId;
  const explicitRequired = mode !== 'internal' && !requestedExplicitly;
  const policy = ctx.decidePolicy(
    {
      surface: risk.surface,
      operation: 'subagent-runtime-spawn',
      target: firstLine(task),
      profile: input.securityProfile || undefined,
      workspace: ctx.projectRoot,
      sourceTrust: 'trusted',
      risk:
        blockedByDepth || blockedByLeafRole || explicitRequired ? 'forbidden' : approvalRequired ? 'review' : 'safe',
      blocked: blockedByDepth || blockedByLeafRole || explicitRequired,
      userConfirmationRequired: approvalRequired,
      reasons: buildPolicyReasons({
        risk,
        requestedExplicitly,
        explicitRequired,
        approvalRequired,
        blockedByDepth,
        blockedByLeafRole,
        depth,
        childCount,
      }),
      metadata: {
        mode,
        executionMode,
        sourceSurface,
        depth,
        childCount,
        maxSpawnDepth: limits.maxSpawnDepth,
        maxChildren: limits.maxChildren,
        roleMode,
      },
    },
    { now: ctx.now },
  );

  if (!policy.allowed) {
    const status: ZavorthSubagentRuntimeStatus = policy.requiresUserConfirmation ? 'approval-required' : 'denied';
    const receipt = ctx.snapshotSupport.buildReceipt({
      kind: policy.requiresUserConfirmation ? 'subagent-spawn' : 'denial',
      status: policy.requiresUserConfirmation ? 'approval-required' : 'deny',
      generatedAt,
      actorId,
      channel,
      target: firstLine(task),
      action: 'subagents.spawn',
      policy,
      approvalId,
      risk: policy.requiresUserConfirmation ? 'review' : 'forbidden',
      reasons: policy.reasons,
      workspaceMutationPerformed: false,
      externalIoPerformed: false,
      upstreamCodeExecuted: false,
      evidence: {
        autoInvocationDecisionId: autoInvocation?.decisionId || null,
        autoInvocationSelectedBy: autoInvocation?.selectedBy || null,
        autoInvocationConfidence: autoInvocation?.confidence ?? null,
        roleMode,
      },
    });
    if (autoInvocation) {
      state.autoInvocationDecisions.push(autoInvocation);
    }
    state.receipts.push(receipt);
    state.timeline.push(
      ctx.snapshotSupport.event({
        generatedAt,
        kind: policy.requiresUserConfirmation ? 'approval' : 'denial',
        status,
        detail: policy.reasons.join(' '),
        receiptId: receipt.id,
      }),
    );
    ctx.stateSupport.persistIfNeeded(state, input);
    return ctx.snapshotSupport.snapshot({
      state,
      action: 'subagents.spawn',
      mode,
      status,
      selectedSessionId: null,
      selectedRunId: null,
      limits,
    });
  }

  const governed = ctx.governedSubagents.buildSnapshot({
    projectRoot: ctx.projectRoot,
    task,
    roleIds: input.roleIds || [],
    prepare: true,
    securityProfile: input.securityProfile,
  });
  const profiles = pickSubagentProfiles(ctx.governedSubagents.listProfiles(), governed.selectedProfileIds);
  const roleIds = profiles.map((profile) => profile.id);
  const sessionId = `subagent-session:${stableId(generatedAt, task, mode)}`;
  const runId = `subagent-run:${stableId(sessionId, generatedAt)}`;
  const liveResult = await maybeExecuteLiveWorkersHelper(ctx.liveSubagents, {
    input,
    executionMode,
    runId,
    parentRunId: normalizeNullable(input.parentRunId),
    sessionId,
    task,
    mode,
    channel,
    actorId,
    profiles,
    limits,
  });
  const output = liveResult?.output || buildRuntimeOutput(task, roleIds, mode);
  const liveWorkerBlocked = Boolean(
    liveResult &&
      liveResult.workerResults.length > 0 &&
      liveResult.workerResults.every((worker) => worker.status === 'failed'),
  );
  const subagentReceipts = profiles.map((profile) =>
    buildSubagentReceiptHelper({
      profile,
      runId,
      policy,
      approvalId,
      risk,
      limits,
      status: mode === 'oneshot' || mode === 'internal' || liveResult ? 'completed' : 'planned',
    }),
  );
  const completed = !liveWorkerBlocked && (mode === 'oneshot' || mode === 'internal' || Boolean(liveResult));
  const status: ZavorthSubagentRuntimeStatus = liveWorkerBlocked ? 'blocked' : completed ? 'completed' : 'running';
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: 'subagent-spawn',
    status: liveWorkerBlocked ? 'blocked' : 'pass',
    generatedAt,
    actorId,
    channel,
    target: firstLine(task),
    action: 'subagents.spawn',
    policy,
    approvalId,
    risk: risk.receiptRisk,
    reasons: policy.reasons,
    workspaceMutationPerformed: false,
    externalIoPerformed: liveResult?.externalIoPerformed || false,
    upstreamCodeExecuted: false,
    evidence: {
      sessionId,
      runId,
      mode,
      executionMode,
      sourceSurface,
      roles: roleIds.join(','),
      liveWorkers: liveResult?.workerResults.length || 0,
      autoInvocationDecisionId: autoInvocation?.decisionId || null,
      autoInvocationSelectedBy: autoInvocation?.selectedBy || null,
      autoInvocationConfidence: autoInvocation?.confidence ?? null,
    },
  });
  const session: ZavorthSubagentRuntimeSession = {
    sessionId,
    mode,
    roleMode,
    executionMode,
    sourceSurface,
    channel,
    actorId,
    threadId: normalizeNullable(input.threadId),
    status,
    createdAt: generatedAt,
    updatedAt: generatedAt,
    roleIds,
    profileSummaries: profiles.map((profile) => {
      const identity = buildSubagentIdentity({
        roleId: profile.id,
        sessionId,
        status,
        label: profile.label,
      });
      return {
        id: profile.id,
        label: identity.displayName,
        objective: profile.objective,
        identity,
      };
    }),
    messages: [
      ctx.snapshotSupport.message(generatedAt, 'user', task, receipt.id),
      ctx.snapshotSupport.message(generatedAt, 'subagent', output, receipt.id),
    ],
    runIds: [runId],
  };
  const run: ZavorthSubagentRuntimeRun = {
    runId,
    sessionId,
    parentRunId: normalizeNullable(input.parentRunId),
    mode,
    roleMode,
    executionMode,
    sourceSurface,
    roleIds,
    task,
    status,
    startedAt: generatedAt,
    completedAt: completed || liveWorkerBlocked ? liveResult?.completedAt || generatedAt : null,
    summary: completed
      ? liveResult?.summary || `Completed governed ${mode} subagent run with ${roleIds.length} role(s).`
      : liveWorkerBlocked
        ? liveResult?.summary || 'Live subagent workers were blocked or failed.'
        : null,
    output: completed || liveWorkerBlocked ? output : null,
    policyReceipt: policy.receipt,
    subagentReceipts,
    workerResults: liveResult?.workerResults || [],
    invocationReceiptId: receipt.id,
    autoInvocation,
  };

  if (autoInvocation) {
    state.autoInvocationDecisions.push(autoInvocation);
  }
  state.sessions.push(session);
  state.runs.push(run);
  state.receipts.push(receipt);
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'spawn',
      sessionId,
      runId,
      status,
      detail: `Spawned ${mode} governed subagent runtime for ${roleIds.join(', ')} (${executionMode}).`,
      receiptId: receipt.id,
    }),
  );
  ctx.snapshotSupport.pushObservability(state, {
    generatedAt,
    name: 'subagent.created',
    status,
    detail: `Created ${roleMode} subagent run.`,
    sessionId,
    runId,
    parentRunId: run.parentRunId,
    roleId: roleIds[0] || null,
    receiptId: receipt.id,
  });
  ctx.snapshotSupport.pushObservability(state, {
    generatedAt,
    name: 'subagent.started',
    status,
    detail: `Started ${executionMode} subagent run.`,
    sessionId,
    runId,
    parentRunId: run.parentRunId,
    roleId: roleIds[0] || null,
    receiptId: receipt.id,
  });
  ctx.snapshotSupport.pushObservability(state, {
    generatedAt: run.completedAt || generatedAt,
    name:
      status === 'completed' ? 'subagent.completed' : status === 'blocked' ? 'subagent.blocked' : 'subagent.started',
    status,
    detail: run.summary || `Subagent run is ${status}.`,
    sessionId,
    runId,
    parentRunId: run.parentRunId,
    roleId: roleIds[0] || null,
    receiptId: receipt.id,
  });
  for (const worker of liveResult?.workerResults || []) {
    state.timeline.push(
      ctx.snapshotSupport.event({
        generatedAt: worker.completedAt,
        kind: 'worker',
        sessionId,
        runId,
        status: worker.status === 'completed' ? 'completed' : 'failed',
        detail: `${worker.roleId} ${worker.status} via ${worker.backend}.`,
        receiptId: receipt.id,
      }),
    );
  }
  ctx.stateSupport.persistIfNeeded(state, input);
  return ctx.snapshotSupport.snapshot({
    state,
    action: 'subagents.spawn',
    mode,
    status,
    selectedSessionId: sessionId,
    selectedRunId: runId,
    limits,
  });
}

export async function executeSubagentSpawnBatch(
  ctx: SubagentRuntimeActionContext,
  input: ZavorthSubagentRuntimeCommandInput,
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const tasks = normalizeTasks(input.tasks, input.task || input.message);
  if (input.persistState === false) {
    const aggregate = ctx.stateSupport.readState();
    aggregate.sessions = [];
    aggregate.runs = [];
    aggregate.timeline = [];
    aggregate.receipts = [];
    aggregate.observabilityEvents = [];
    for (const task of tasks) {
      const snapshot = await executeSubagentSpawn(ctx, {
        ...input,
        action: 'subagents.spawn',
        task,
        explicitSubagents: input.explicitSubagents !== false,
        persistState: false,
      });
      aggregate.sessions.push(...snapshot.sessions);
      aggregate.runs.push(...snapshot.runs);
      aggregate.timeline.push(...snapshot.timeline);
      aggregate.receipts.push(...snapshot.receipts);
      aggregate.observabilityEvents.push(...snapshot.observability.events);
    }
    aggregate.batchRuns += 1;
    const latestRun = [...aggregate.runs].sort(compareSubagentRunsByActivity)[0] || null;
    return ctx.snapshotSupport.snapshot({
      state: aggregate,
      action: 'subagents.spawn_batch',
      mode: normalizeMode(input.mode),
      status: 'completed',
      selectedSessionId: latestRun?.sessionId || null,
      selectedRunId: latestRun?.runId || null,
      limits: ctx.stateSupport.resolveLimits(input, aggregate.dynamicConfig.settings),
    });
  }
  for (const task of tasks) {
    await executeSubagentSpawn(ctx, {
      ...input,
      action: 'subagents.spawn',
      task,
      explicitSubagents: input.explicitSubagents !== false,
      persistState: true,
    });
  }
  const state = ctx.stateSupport.readState();
  const generatedAt = ctx.now().toISOString();
  state.batchRuns += 1;
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'spawn_batch',
      status: 'completed',
      detail: `Spawned ${tasks.length} governed subagent task(s) in batch.`,
      receiptId: null,
    }),
  );
  ctx.stateSupport.persistIfNeeded(state, input);
  const latestRun = [...state.runs].sort(compareSubagentRunsByActivity)[0] || null;
  return ctx.snapshotSupport.snapshot({
    state,
    action: 'subagents.spawn_batch',
    mode: normalizeMode(input.mode),
    status: 'completed',
    selectedSessionId: latestRun?.sessionId || null,
    selectedRunId: latestRun?.runId || null,
    limits: ctx.stateSupport.resolveLimits(input, state.dynamicConfig.settings),
  });
}
