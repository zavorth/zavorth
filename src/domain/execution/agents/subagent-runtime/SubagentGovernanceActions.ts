/**
 * Subagent governance actions.
 *
 * Owns the cross-surface governance projections of the subagent runtime:
 * the SQLite-backed workboard operations, the dynamic configuration updates
 * and the paired device registry actions. All three produce receipts and
 * run under the read-policy evaluation with safe risk posture.
 */

import {
  type ZavorthSubagentRuntimeAction,
  type ZavorthSubagentRuntimeSnapshot,
  type ZavorthSubagentRuntimePairedDevicesProjection,
  type ZavorthSubagentDynamicConfigSettings,
} from '../../../../contracts/runtime/ZavorthSubagentRuntimeContract.js';
import { ZavorthSubagentBoardService } from '../../application/ZavorthSubagentBoardService.js';
import {
  DEFAULT_LIMITS,
  classifyRisk,
  firstLine,
  mapBoardRisk,
  normalizeChannel,
  normalizeDynamicConfig,
  normalizeMode,
  normalizeNullable,
  normalizeRoleMode,
  normalizeSandboxBackend,
  normalizeStringList,
  normalizeTasks,
  normalizeText,
  stableId,
} from '../ZavorthSubagentRuntimeHelpers.js';
import { decideSubagentReadPolicy } from './SubagentPolicySupport.js';
import type { SubagentRuntimeActionContext, ZavorthSubagentRuntimeCommandInput } from './SubagentRuntimeTypes.js';

export async function executeSubagentBoardAction(
  ctx: SubagentRuntimeActionContext,
  action: Extract<
    ZavorthSubagentRuntimeAction,
    | 'subagents.board.create'
    | 'subagents.board.claim'
    | 'subagents.board.heartbeat'
    | 'subagents.board.complete'
    | 'subagents.board.block'
  >,
  input: ZavorthSubagentRuntimeCommandInput,
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const generatedAt = ctx.now().toISOString();
  const board = new ZavorthSubagentBoardService({ dbPath: ctx.boardDbPath, now: ctx.now });
  let selectedTaskId: string | null = normalizeNullable(input.taskId);
  let detail = 'Subagent workboard state read.';
  try {
    if (action === 'subagents.board.create') {
      const tasks = normalizeTasks(input.tasks, input.task || input.message);
      const session = board.createSession({
        objective: firstLine(input.task || tasks[0] || 'Subagent workboard mission'),
        sourceSurface: normalizeChannel(input.channel),
        maxDepth: state.dynamicConfig.settings.maxSpawnDepth,
        maxChildren: state.dynamicConfig.settings.maxConcurrentChildren,
        costCapUsd: DEFAULT_LIMITS.maxCostUsd,
      });
      const enqueued = tasks.map((task) =>
        board.enqueueTask({
          sessionId: session.sessionId,
          title: task,
          risk: mapBoardRisk(classifyRisk(task, normalizeMode(input.mode), {
            riskHints: input.riskHints || null,
            requestedExplicitly: input.explicitSubagents === true,
          })),
          approvalId: input.approvalId,
        }),
      );
      selectedTaskId = enqueued[0]?.taskId || null;
      detail = `Created workboard session with ${enqueued.length} task(s).`;
    } else if (action === 'subagents.board.claim') {
      const claimed = board.claimNextTask({
        workerId: normalizeText(input.workerId, 'worker'),
        heartbeatTtlMs: state.dynamicConfig.settings.childTimeoutMs,
      });
      selectedTaskId = claimed?.taskId || null;
      detail = claimed ? `Task claimed by ${normalizeText(input.workerId, 'worker')}.`
        : 'No queued workboard task is available.';
    } else if (action === 'subagents.board.heartbeat') {
      board.recordHeartbeat({
        workerId: normalizeText(input.workerId, 'worker'),
        taskId: selectedTaskId,
        heartbeatTtlMs: state.dynamicConfig.settings.childTimeoutMs,
      });
      detail = 'Workboard heartbeat recorded.';
    } else if (action === 'subagents.board.complete' && selectedTaskId) {
      const task = board.completeTask({
        taskId: selectedTaskId,
        workerId: normalizeText(input.workerId, 'worker'),
        status: 'completed',
        summary: normalizeText(input.message, 'Task completed.'),
        comment: normalizeText(input.message, 'Task completed.'),
        evidenceRefs: [],
        artifactRefs: [],
      });
      detail = `Completed workboard task ${task.taskId}.`;
    } else if (action === 'subagents.board.block' && selectedTaskId) {
      const task = board.completeTask({
        taskId: selectedTaskId,
        workerId: normalizeText(input.workerId, 'worker'),
        status: 'blocked',
        summary: normalizeText(input.message, 'Task blocked.'),
        comment: normalizeText(input.message, 'Task blocked.'),
        evidenceRefs: ['blocked'],
        artifactRefs: ['blocked'],
      });
      detail = `Blocked workboard task ${task.taskId}.`;
    }
  } finally {
    board.close();
  }
  const policy = decideSubagentReadPolicy(ctx, action, selectedTaskId || 'subagent-workboard', input);
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: 'cross-surface-command',
    status: 'pass',
    generatedAt,
    actorId: normalizeNullable(input.actorId),
    channel: normalizeChannel(input.channel),
    target: selectedTaskId || 'subagent-workboard',
    action,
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
      kind: action === 'subagents.board.heartbeat' ? 'heartbeat' : 'board',
      status: 'ready',
      detail,
      receiptId: receipt.id,
    }),
  );
  if (action === 'subagents.board.heartbeat') {
    ctx.snapshotSupport.pushObservability(state, {
      generatedAt,
      name: 'subagent.heartbeat',
      status: 'running',
      detail,
      taskId: selectedTaskId,
      receiptId: receipt.id,
    });
  }
  if (action === 'subagents.board.complete') {
    ctx.snapshotSupport.pushObservability(state, {
      generatedAt,
      name: 'subagent.completed',
      status: 'completed',
      detail,
      taskId: selectedTaskId,
      receiptId: receipt.id,
    });
  }
  ctx.stateSupport.persistIfNeeded(state, input);
  return ctx.snapshotSupport.snapshot({
    state,
    action,
    mode: normalizeMode(input.mode),
    status: 'ready',
    selectedSessionId: null,
    selectedRunId: null,
    selectedWorkboardTaskId: selectedTaskId,
    limits: ctx.stateSupport.resolveLimits(input, state.dynamicConfig.settings),
  });
}

export async function updateSubagentDynamicConfig(
  ctx: SubagentRuntimeActionContext,
  input: ZavorthSubagentRuntimeCommandInput,
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const generatedAt = ctx.now().toISOString();
  const patch: Partial<ZavorthSubagentDynamicConfigSettings> = {
    ...(input.configPatch || {}),
    ...(input.maxConcurrentChildren ? { maxConcurrentChildren: input.maxConcurrentChildren } : {}),
    ...(input.maxSpawnDepth ? { maxSpawnDepth: input.maxSpawnDepth } : {}),
    ...(input.childTimeoutMs ? { childTimeoutMs: input.childTimeoutMs } : {}),
    ...(input.roleMode
      ? { defaultRoleMode: normalizeRoleMode(input.roleMode, state.dynamicConfig.settings.defaultRoleMode) }
      : {}),
    ...(input.sandboxBackend
      ? { sandboxBackend: normalizeSandboxBackend(input.sandboxBackend, state.dynamicConfig.settings.sandboxBackend) }
      : {}),
    ...(input.cloudSandboxEnabled !== null && input.cloudSandboxEnabled !== undefined
      ? { cloudSandboxEnabled: input.cloudSandboxEnabled }
      : {}),
    ...(input.inheritToolsets !== null && input.inheritToolsets !== undefined
      ? { inheritToolsets: input.inheritToolsets }
      : {}),
  };
  const policy = decideSubagentReadPolicy(ctx, 'subagent-runtime-config-update', 'subagent-dynamic-config', input);
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: 'cross-surface-command',
    status: 'pass',
    generatedAt,
    actorId: normalizeNullable(input.actorId),
    channel: normalizeChannel(input.channel),
    target: 'subagent-dynamic-config',
    action: 'subagents.config.update',
    policy,
    approvalId: normalizeNullable(input.approvalId),
    risk: 'safe',
    reasons: policy.reasons,
    workspaceMutationPerformed: false,
    externalIoPerformed: false,
    upstreamCodeExecuted: false,
  });
  state.dynamicConfig = {
    settings: normalizeDynamicConfig({
      ...state.dynamicConfig.settings,
      ...patch,
    }),
    updatedAt: generatedAt,
    updatedBy: normalizeNullable(input.actorId),
    receiptId: receipt.id,
    auditReceipts: [
      {
        receiptId: receipt.id,
        status: receipt.status,
        summary: 'Subagent dynamic configuration updated.',
      },
      ...state.dynamicConfig.auditReceipts,
    ].slice(0, 25),
  };
  state.receipts.push(receipt);
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'config',
      status: 'ready',
      detail: 'Subagent dynamic configuration updated.',
      receiptId: receipt.id,
    }),
  );
  ctx.stateSupport.persistIfNeeded(state, input);
  return ctx.snapshotSupport.snapshot({
    state,
    action: 'subagents.config.update',
    mode: normalizeMode(input.mode),
    status: 'ready',
    selectedSessionId: null,
    selectedRunId: null,
    limits: ctx.stateSupport.resolveLimits(input, state.dynamicConfig.settings),
  });
}

export async function executeSubagentDeviceAction(
  ctx: SubagentRuntimeActionContext,
  action: Extract<
    ZavorthSubagentRuntimeAction,
    'subagents.device.list' | 'subagents.device.approve' | 'subagents.device.revoke'
  >,
  input: ZavorthSubagentRuntimeCommandInput,
): Promise<ZavorthSubagentRuntimeSnapshot> {
  const state = ctx.stateSupport.readState();
  const generatedAt = ctx.now().toISOString();
  const deviceId = normalizeText(input.deviceId, 'local-device');
  const policy = decideSubagentReadPolicy(ctx, action, deviceId, input);
  const receipt = ctx.snapshotSupport.buildReceipt({
    kind: 'cross-surface-command',
    status: 'pass',
    generatedAt,
    actorId: normalizeNullable(input.actorId),
    channel: normalizeChannel(input.channel),
    target: deviceId,
    action,
    policy,
    approvalId: normalizeNullable(input.approvalId),
    risk: 'safe',
    reasons: policy.reasons,
    workspaceMutationPerformed: false,
    externalIoPerformed: false,
    upstreamCodeExecuted: false,
  });
  if (action === 'subagents.device.approve') {
    const capabilities =
      normalizeStringList(input.deviceCapabilities).length > 0
        ? normalizeStringList(input.deviceCapabilities)
        : ['device.info'];
    const approvedDevice: ZavorthSubagentRuntimePairedDevicesProjection['devices'][number] = {
      deviceId,
      label: normalizeText(input.deviceLabel, deviceId),
      status: 'approved',
      transport: 'local',
      capabilities,
      approvedCapabilities: capabilities,
      sensitiveCapabilitiesRequireApproval: true,
      lastSeenAt: generatedAt,
      trust: {
        publicKeyFingerprint: `local:${stableId(deviceId, capabilities.join(','))}`,
        approvalId: normalizeNullable(input.approvalId),
        revokedReason: null,
      },
    };
    state.pairedDevices = [
      approvedDevice,
      ...state.pairedDevices.filter((device) => device.deviceId !== deviceId),
    ].slice(0, 50);
  } else if (action === 'subagents.device.revoke') {
    state.pairedDevices = state.pairedDevices.map(
      (device): ZavorthSubagentRuntimePairedDevicesProjection['devices'][number] =>
        device.deviceId === deviceId
          ? {
              ...device,
              status: 'revoked',
              approvedCapabilities: [],
              trust: {
                ...device.trust,
                approvalId: normalizeNullable(input.approvalId) || device.trust.approvalId,
                revokedReason: normalizeText(input.message, 'Device revoked.'),
              },
            }
          : device,
    );
  }
  state.receipts.push(receipt);
  state.timeline.push(
    ctx.snapshotSupport.event({
      generatedAt,
      kind: 'device',
      status: 'ready',
      detail:
        action === 'subagents.device.list'
          ? 'Paired device registry listed.'
          : `Paired device action applied: ${action}.`,
      receiptId: receipt.id,
    }),
  );
  ctx.stateSupport.persistIfNeeded(state, input);
  return ctx.snapshotSupport.snapshot({
    state,
    action,
    mode: normalizeMode(input.mode),
    status: 'ready',
    selectedSessionId: null,
    selectedRunId: null,
    limits: ctx.stateSupport.resolveLimits(input, state.dynamicConfig.settings),
  });
}
