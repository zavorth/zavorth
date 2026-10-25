/**
 * Subagent session actions.
 *
 * Owns the session-scoped surface of the subagent runtime: appending messages
 * (with live worker execution), reading, summarizing (with the handoff audit),
 * listing, wait/cancel run-state transitions and the not-found denial
 * snapshot shared by the session flows.
 */

import {
  type ZavorthSubagentRuntimeAction,
  type ZavorthSubagentRuntimeSnapshot,
} from '../../../../contracts/runtime/ZavorthSubagentRuntimeContract.js';
import {
  pickSubagentProfiles,
  maybeExecuteLiveWorkers as maybeExecuteLiveWorkersHelper,
  buildSubagentReceipt as buildSubagentReceiptHelper,
} from '../ZavorthSubagentReceiptBuilder.js';
import { reviewHandoffText } from '../../../../domain/governance/policy/handoffReview.js';
import {
  buildRuntimeOutput,
  classifyRisk,
  last,
  normalizeChannel,
  normalizeNullable,
  normalizeMode,
  normalizeSourceSurface,
  normalizeText,
  resolveExecutionMode,
  stableId,
  summarizeMessages,
  type StoredState,
} from '../ZavorthSubagentRuntimeHelpers.js';
import { decideSubagentReadPolicy } from './SubagentPolicySupport.js';
import type { SubagentRuntimeActionContext, ZavorthSubagentRuntimeCommandInput } from './SubagentRuntimeTypes.js';

export async function sendSubagentSessionMessage(
  ctx: SubagentRuntimeActionContext,
  input: ZavorthSubagentRuntimeCommandInput,
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const generatedAt = ctx.now().toISOString();
  const session = ctx.stateSupport.findSession(state, input.sessionId || input.runId || null);
  const sessionId = session?.sessionId || normalizeNullable(input.sessionId);
  const messageText = normalizeText(input.message || input.task, '');
  const channel = normalizeChannel(input.channel || session?.channel);
  const actorId = normalizeNullable(input.actorId || session?.actorId);
  if (!session || !messageText) {
    return buildSubagentNotFoundSnapshot(ctx, state, 'subagents.send', sessionId, input);
  }
  const risk = classifyRisk(messageText, session.mode, { riskHints: input.riskHints || null });
  const approvalId = normalizeNullable(input.approvalId);
  const policy = ctx.decidePolicy(
    {
      surface: risk.surface,
      operation: 'subagent-runtime-send',
      target: sessionId || 'unknown-session',
      profile: input.securityProfile || undefined,
      workspace: ctx.projectRoot,
      sourceTrust: 'trusted',
      risk: risk.requiresApproval && !approvalId ? 'review' : 'safe',
      userConfirmationRequired: risk.requiresApproval && !approvalId,
      reasons: ['Subagent session message evaluated by Policy Broker before append.', risk.reason],
    },
    { now: ctx.now },
  );
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: policy.allowed ? 'subagent-send' : 'denial',
    status: policy.requiresUserConfirmation ? 'approval-required' : policy.allowed ? 'pass' : 'deny',
    generatedAt,
    actorId,
    channel,
    target: sessionId || 'unknown-session',
    action: 'subagents.send',
    policy,
    approvalId,
    risk: policy.requiresUserConfirmation ? 'review' : policy.allowed ? risk.receiptRisk : 'forbidden',
    reasons: policy.reasons,
    workspaceMutationPerformed: false,
    externalIoPerformed: false,
    upstreamCodeExecuted: false,
  });
  state.receipts.push(receipt);
  if (!policy.allowed) {
    state.timeline.push(
      ctx.snapshotSupport.event({
        generatedAt,
        kind: policy.requiresUserConfirmation ? 'approval' : 'denial',
        sessionId,
        status: policy.requiresUserConfirmation ? 'approval-required' : 'denied',
        detail: policy.reasons.join(' '),
        receiptId: receipt.id,
      }),
    );
    ctx.stateSupport.persistIfNeeded(state, input);
    return ctx.snapshotSupport.snapshot({
      state,
      action: 'subagents.send',
      mode: session.mode,
      status: policy.requiresUserConfirmation ? 'approval-required' : 'denied',
      selectedSessionId: sessionId,
      selectedRunId: last(session.runIds),
      limits: ctx.stateSupport.resolveLimits(input),
    });
  }
  const executionMode = resolveExecutionMode(input, session.executionMode);
  const sourceSurface = normalizeSourceSurface(input.sourceSurface, session.mode);
  const profiles = pickSubagentProfiles(ctx.governedSubagents.listProfiles(), session.roleIds);
  const runId = `subagent-run:${stableId(session.sessionId, generatedAt, messageText)}`;
  const limits = ctx.stateSupport.resolveLimits(input, state.dynamicConfig.settings);
  const liveResult = await maybeExecuteLiveWorkersHelper(ctx.liveSubagents, {
    input,
    executionMode,
    runId,
    parentRunId: null,
    sessionId: session.sessionId,
    task: messageText,
    mode: session.mode,
    channel,
    actorId,
    profiles,
    limits,
  });
  const output = liveResult?.output || buildRuntimeOutput(messageText, session.roleIds, session.mode);
  const liveWorkerBlocked = Boolean(
    liveResult &&
      liveResult.workerResults.length > 0 &&
      liveResult.workerResults.every((worker) => worker.status === 'failed'),
  );
  receipt.guarantees.externalIoPerformed = liveResult?.externalIoPerformed || false;
  receipt.evidence = {
    ...receipt.evidence,
    executionMode,
    sourceSurface,
    liveWorkers: liveResult?.workerResults.length || 0,
  };
  if (liveResult) {
    const subagentReceipts = profiles.map((profile) =>
      buildSubagentReceiptHelper({
        profile,
        runId,
        policy,
        approvalId,
        risk,
        limits,
        status: 'completed',
      }),
    );
    state.runs.push({
      runId,
      sessionId: session.sessionId,
      parentRunId: last(session.runIds),
      mode: session.mode,
      roleMode: session.roleMode,
      executionMode,
      sourceSurface,
      roleIds: session.roleIds,
      task: messageText,
      status: liveWorkerBlocked ? 'blocked' : 'completed',
      startedAt: generatedAt,
      completedAt: liveResult.completedAt,
      summary: liveResult.summary,
      output,
      policyReceipt: policy.receipt,
      subagentReceipts,
      workerResults: liveResult.workerResults,
      invocationReceiptId: receipt.id,
      autoInvocation: null,
    });
    session.runIds.push(runId);
    for (const worker of liveResult.workerResults) {
      state.timeline.push(
        ctx.snapshotSupport.event({
          generatedAt: worker.completedAt,
          kind: 'worker',
          sessionId: session.sessionId,
          runId,
          status: worker.status === 'completed' ? 'completed' : 'failed',
          detail: `${worker.roleId} ${worker.status} via ${worker.backend}.`,
          receiptId: receipt.id,
        }),
      );
    }
  }
  session.messages.push(ctx.snapshotSupport.message(generatedAt, 'user', messageText, receipt.id));
  session.messages.push(ctx.snapshotSupport.message(generatedAt, 'subagent', output, receipt.id));
  session.executionMode = executionMode;
  session.sourceSurface = sourceSurface;
  session.status = liveWorkerBlocked ? 'blocked' : session.status;
  session.updatedAt = generatedAt;
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'send',
      sessionId,
      runId: last(session.runIds),
      status: session.status,
      detail: 'Message appended to governed subagent session.',
      receiptId: receipt.id,
    }),
  );
  ctx.stateSupport.persistIfNeeded(state, input);
  return ctx.snapshotSupport.snapshot({
    state,
    action: 'subagents.send',
    mode: session.mode,
    status: session.status,
    selectedSessionId: sessionId,
    selectedRunId: last(session.runIds),
    limits: ctx.stateSupport.resolveLimits(input),
  });
}

export async function readSubagentSession(
  ctx: SubagentRuntimeActionContext,
  input: ZavorthSubagentRuntimeCommandInput,
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const session = ctx.stateSupport.findSession(state, input.sessionId || input.runId || null);
  const sessionId = session?.sessionId || normalizeNullable(input.sessionId);
  if (!session) {
    return buildSubagentNotFoundSnapshot(ctx, state, 'subagents.read', sessionId, input);
  }
  const generatedAt = ctx.now().toISOString();
  const policy = decideSubagentReadPolicy(ctx, 'subagent-runtime-read', sessionId || 'unknown-session', input);
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: 'subagent-read',
    status: 'pass',
    generatedAt,
    actorId: normalizeNullable(input.actorId || session.actorId),
    channel: normalizeChannel(input.channel || session.channel),
    target: sessionId || 'unknown-session',
    action: 'subagents.read',
    policy,
    approvalId: normalizeNullable(input.approvalId),
    risk: 'safe',
    reasons: policy.reasons,
    workspaceMutationPerformed: false,
    externalIoPerformed: false,
    upstreamCodeExecuted: false,
  });
  state.receipts.push(receipt);
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'read',
      sessionId,
      runId: last(session.runIds),
      status: session.status,
      detail: 'Subagent session read with receipt.',
      receiptId: receipt.id,
    }),
  );
  ctx.stateSupport.persistIfNeeded(state, input);
  return ctx.snapshotSupport.snapshot({
    state,
    action: 'subagents.read',
    mode: session.mode,
    status: session.status,
    selectedSessionId: sessionId,
    selectedRunId: last(session.runIds),
    limits: ctx.stateSupport.resolveLimits(input),
  });
}

export async function summarizeSubagentSession(
  ctx: SubagentRuntimeActionContext,
  input: ZavorthSubagentRuntimeCommandInput,
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const session = ctx.stateSupport.findSession(state, input.sessionId || input.runId || null);
  const sessionId = session?.sessionId || normalizeNullable(input.sessionId);
  if (!session) {
    return buildSubagentNotFoundSnapshot(ctx, state, 'subagents.summarize', sessionId, input);
  }
  const generatedAt = ctx.now().toISOString();
  const policy = decideSubagentReadPolicy(ctx, 'subagent-runtime-summarize', sessionId || 'unknown-session', input);
  const summary = summarizeMessages(session.messages);
  const handoffAudit = ctx.stepLedger.review(session.sessionId);
  const handoffFlagged = handoffAudit.flagged;
  const textReview = reviewHandoffText(summary);
  const textFlagged = textReview.injectionRules.length > 0;
  const flagged = handoffFlagged || textFlagged;
  const flagReasons = [
    ...(handoffFlagged ? [`Handoff audit flagged the cumulative session transcript (${handoffAudit.rule}).`, ...handoffAudit.reasons] : []),
    ...(textFlagged ? [`Summary text carries injected instructions (${textReview.injectionRules.join(', ')}).`] : []),
  ];
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: 'subagent-summarize',
    status: flagged ? 'attention' : 'pass',
    generatedAt,
    actorId: normalizeNullable(input.actorId || session.actorId),
    channel: normalizeChannel(input.channel || session.channel),
    target: sessionId || 'unknown-session',
    action: 'subagents.summarize',
    policy,
    approvalId: normalizeNullable(input.approvalId),
    risk: flagged ? 'review' : 'safe',
    reasons: [...policy.reasons, ...flagReasons],
    workspaceMutationPerformed: false,
    externalIoPerformed: false,
    upstreamCodeExecuted: false,
    evidence: {
      summary,
      handoffAuditFlagged: handoffFlagged,
      handoffAuditRule: handoffAudit.rule,
      handoffAuditSteps: handoffAudit.steps,
      handoffDeniedAttempts: handoffAudit.deniedAttempts,
      summaryInjectionRules: textReview.injectionRules.join(', ') || null,
    },
  });
  state.receipts.push(receipt);
  session.messages.push(ctx.snapshotSupport.message(generatedAt, 'system', summary, receipt.id));
  if (flagged) {
    session.messages.push(ctx.snapshotSupport.message(
      generatedAt,
      'system',
      `Handoff audit: ${flagReasons.join(' ')}`,
      receipt.id,
    ));
  }
  session.updatedAt = generatedAt;
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'summarize',
      sessionId,
      runId: last(session.runIds),
      status: session.status,
      detail: 'Subagent session summarized with traceable receipt.',
      receiptId: receipt.id,
    }),
  );
  ctx.stateSupport.persistIfNeeded(state, input);
  return ctx.snapshotSupport.snapshot({
    state,
    action: 'subagents.summarize',
    mode: session.mode,
    status: session.status,
    selectedSessionId: sessionId,
    selectedRunId: last(session.runIds),
    limits: ctx.stateSupport.resolveLimits(input),
  });
}

export async function listSubagentRuntime(
  ctx: SubagentRuntimeActionContext,
  input: ZavorthSubagentRuntimeCommandInput = {},
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const generatedAt = ctx.now().toISOString();
  const policy = decideSubagentReadPolicy(ctx, 'subagent-runtime-list', 'all-subagents', input);
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: 'subagent-list',
    status: 'pass',
    generatedAt,
    actorId: normalizeNullable(input.actorId),
    channel: normalizeChannel(input.channel),
    target: 'all-subagents',
    action: 'subagents.list',
    policy,
    approvalId: normalizeNullable(input.approvalId),
    risk: 'safe',
    reasons: policy.reasons,
    workspaceMutationPerformed: false,
    externalIoPerformed: false,
    upstreamCodeExecuted: false,
  });
  state.receipts.push(receipt);
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'list',
      status: 'ready',
      detail: 'Listed governed subagent runtime state.',
      receiptId: receipt.id,
    }),
  );
  ctx.stateSupport.persistIfNeeded(state, input);
  return ctx.snapshotSupport.snapshot({
    state,
    action: 'subagents.list',
    mode: normalizeMode(input.mode),
    status: 'ready',
    selectedSessionId: null,
    selectedRunId: null,
    limits: ctx.stateSupport.resolveLimits(input),
  });
}

export async function updateSubagentRunState(
  ctx: SubagentRuntimeActionContext,
  input: ZavorthSubagentRuntimeCommandInput,
  action: ZavorthSubagentRuntimeAction,
  kind: 'wait' | 'cancel',
  status: 'completed' | 'cancelled',
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const generatedAt = ctx.now().toISOString();
  const session = ctx.stateSupport.findSession(state, input.sessionId || input.runId || null);
  const sessionId = session?.sessionId || normalizeNullable(input.sessionId);
  const runId = normalizeNullable(input.runId) || session?.runIds.at(-1) || null;
  const run = ctx.stateSupport.findRun(state, runId || sessionId);
  if (!run || !session) {
    return buildSubagentNotFoundSnapshot(ctx, state, action, sessionId || runId, input);
  }
  const policy = decideSubagentReadPolicy(ctx, `subagent-runtime-${kind}`, run.runId, input);
  const handoffAudit = ctx.stepLedger.review(session.sessionId);
  const handoffFlagged = handoffAudit.flagged;
  run.status = status;
  run.completedAt = generatedAt;
  run.summary =
    status === 'completed'
      ? `Completed governed subagent run ${run.runId}.`
      : `Cancelled governed subagent run ${run.runId}.`;
  if (handoffFlagged) {
    run.summary = `${run.summary} Handoff audit flagged the session transcript (${handoffAudit.rule}).`;
  }
  run.output = run.output || buildRuntimeOutput(run.task, run.roleIds, run.mode);
  session.status = status;
  session.updatedAt = generatedAt;
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: kind === 'wait' ? 'subagent-wait' : 'subagent-cancel',
    status: handoffFlagged ? 'attention' : 'pass',
    generatedAt,
    actorId: normalizeNullable(input.actorId || session.actorId),
    channel: normalizeChannel(input.channel || session.channel),
    target: run.runId,
    action,
    policy,
    approvalId: normalizeNullable(input.approvalId),
    risk: handoffFlagged ? 'review' : 'safe',
    reasons: [
      ...policy.reasons,
      ...(handoffFlagged
        ? [`Handoff audit flagged the cumulative session transcript (${handoffAudit.rule}).`, ...handoffAudit.reasons]
        : []),
    ],
    workspaceMutationPerformed: false,
    externalIoPerformed: false,
    upstreamCodeExecuted: false,
    evidence: {
      handoffAuditFlagged: handoffFlagged,
      handoffAuditRule: handoffAudit.rule,
      handoffAuditSteps: handoffAudit.steps,
      handoffDeniedAttempts: handoffAudit.deniedAttempts,
    },
  });
  state.receipts.push(receipt);
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind,
      sessionId: session.sessionId,
      runId: run.runId,
      status,
      detail: run.summary,
      receiptId: receipt.id,
    }),
  );
  ctx.stateSupport.persistIfNeeded(state, input);
  ctx.stepLedger.clear(session.sessionId);
  return ctx.snapshotSupport.snapshot({
    state,
    action,
    mode: run.mode,
    status,
    selectedSessionId: session.sessionId,
    selectedRunId: run.runId,
    limits: ctx.stateSupport.resolveLimits(input),
  });
}

export function buildSubagentNotFoundSnapshot(
  ctx: SubagentRuntimeActionContext,
  state: StoredState,
  action: ZavorthSubagentRuntimeAction,
  target: string | null,
  input: ZavorthSubagentRuntimeCommandInput,
): ZavorthSubagentRuntimeSnapshot {
  const generatedAt = ctx.now().toISOString();
  const policy = ctx.decidePolicy(
    {
      surface: 'skill',
      operation: action,
      target: target || 'missing-subagent-session',
      profile: input.securityProfile || undefined,
      blocked: true,
      risk: 'forbidden',
      rule: 'SUBAGENT_RUNTIME_NOT_FOUND',
      reasons: ['Subagent session or run was not found.'],
    },
    { now: ctx.now },
  );
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: 'denial',
    status: 'deny',
    generatedAt,
    actorId: normalizeNullable(input.actorId),
    channel: normalizeChannel(input.channel),
    target: target || 'missing-subagent-session',
    action,
    policy,
    approvalId: normalizeNullable(input.approvalId),
    risk: 'forbidden',
    reasons: policy.reasons,
    workspaceMutationPerformed: false,
    externalIoPerformed: false,
    upstreamCodeExecuted: false,
  });
  state.receipts.push(receipt);
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'denial',
      status: 'not-found',
      detail: 'Subagent session or run was not found.',
      receiptId: receipt.id,
    }),
  );
  return ctx.snapshotSupport.snapshot({
    state,
    action,
    mode: normalizeMode(input.mode),
    status: 'not-found',
    selectedSessionId: normalizeNullable(input.sessionId),
    selectedRunId: normalizeNullable(input.runId),
    limits: ctx.stateSupport.resolveLimits(input),
  });
}
