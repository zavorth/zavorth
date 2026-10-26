/**
 * Hardware action plane plan execution.
 *
 * The governed mutation flow for physical devices: device registration,
 * preview-only planAction (mutation plan + trust decision + ledger), plan
 * approval, applyPlan (adapter execution with verify + audit) and the
 * provider adapter resolution (Home Assistant REST bridge, MQTT publisher,
 * injected adapters). Providers never connect during preview.
 */

import type { ZavorthMutationPlan } from '../../contracts/runtime/ZavorthMutationPlaneContract.js';
import { HomeAssistantBridge } from '../../domain/ecosystem/tool-runtime/tools/iot/HomeAssistantBridge.js';
import { MQTTPublisher } from '../../domain/ecosystem/tool-runtime/tools/iot/MQTTPublisher.js';
import {
  READ_ONLY_ACTIONS,
  type HardwareActionContext,
  type HardwareActionPlaneSnapshot,
  type HardwareApplyPlanResult,
  type HardwareApplyStatus,
  type HardwareDeviceRecord,
  type HardwareDeviceView,
  type HardwarePlanActionInput,
  type HardwarePlanActionResult,
  type HardwareProviderAdapter,
  type HardwareProviderActionEvidence,
  type HardwareProviderId,
  type HardwareProviderView,
} from './HardwareActionPlaneTypes.js';
import {
  buildHardwareReadinessGates,
  cleanHardwareText,
  normalizeHardwareAction,
  normalizeHardwareActions,
  normalizeHardwareDeviceType,
  normalizeHardwareId,
  normalizeHardwarePayload,
  normalizeHardwareProviderId,
  normalizeHardwareRisk,
  normalizeHardwareVisibility,
  nullableHardwareText,
  resolveHardwareActionRisk,
  toHomeAssistantAction,
} from './HardwareNormalizationSupport.js';
import {
  appendHardwareAudit,
  appendHardwarePolicyLedger,
  appendHardwareAuditToState,
  readHardwareState,
  writeHardwareState,
} from './HardwareStateStore.js';
import {
  buildHardwareSnapshot,
  resolveHardwareActionBlockers,
} from './HardwarePlaneProjection.js';

export function registerHardwareDevice(
  ctx: HardwareActionContext,
  input: Partial<HardwareDeviceRecord> & {
    id: string;
    providerId: HardwareProviderId;
    requestedBy?: string | null;
  },
): HardwareDeviceRecord {
  const state = readHardwareState(ctx);
  const id = normalizeHardwareId(input.id, 'device');
  const providerId = normalizeHardwareProviderId(input.providerId);
  const allowlisted = input.allowlisted === true;
  const device: HardwareDeviceRecord = {
    id,
    label: cleanHardwareText(input.label, id),
    providerId,
    externalId: nullableHardwareText(input.externalId),
    type: normalizeHardwareDeviceType(input.type),
    location: nullableHardwareText(input.location),
    riskLevel: normalizeHardwareRisk(input.riskLevel),
    allowlisted,
    visibility: normalizeHardwareVisibility(input.visibility, allowlisted),
    allowedActions: normalizeHardwareActions(input.allowedActions, input.type),
    lastSeenAt: nullableHardwareText(input.lastSeenAt),
    notes: Array.isArray(input.notes) ? input.notes.map((entry) => cleanHardwareText(entry, '')).filter(Boolean) : [],
    metadata: input.metadata && typeof input.metadata === 'object' ? { ...input.metadata } : {},
  };
  state.devices[id] = device;
  appendHardwareAuditToState(ctx, state, {
    event: 'hardware.device.registered',
    status: allowlisted ? 'previewed' : 'noop',
    providerId,
    deviceId: id,
    action: 'register-device',
    requestedBy: input.requestedBy || null,
    planId: null,
    summary: allowlisted ? `Device ${id} registered and allowlisted for explicit actions.`
      : `Device ${id} registered in read-only mode until explicitly allowlisted.`,
  });
  writeHardwareState(ctx, state);
  return device;
}

export async function planHardwareAction(
  ctx: HardwareActionContext,
  input: HardwarePlanActionInput,
): Promise<HardwarePlanActionResult> {
  const snapshot = await buildHardwareSnapshot(ctx, { includeHidden: true });
  const device = snapshot.devices.find((entry) => entry.id === normalizeHardwareId(input.deviceId, 'device')) || null;
  const action = normalizeHardwareAction(input.action);
  const blockers = resolveHardwareActionBlockers(device, action, snapshot);
  if (!device || blockers.length > 0) {
    appendHardwareAudit(ctx, {
      event: 'hardware.action.blocked',
      status: 'blocked',
      providerId: device?.providerId || null,
      deviceId: device?.id || normalizeHardwareId(input.deviceId, 'device'),
      action,
      requestedBy: input.requestedBy || null,
      planId: null,
      summary: blockers[0] || 'Device not found.',
    });
    return {
      generatedAt: ctx.now().toISOString(),
      status: 'blocked',
      ok: false,
      summary: blockers[0] || 'Device not found.',
      blockers,
      device,
      mutationPlan: null,
      trustDecision: null,
      snapshot: await buildHardwareSnapshot(ctx),
    };
  }

  const actionRisk = resolveHardwareActionRisk(device, action);
  const approvalRequired = input.approvalRequired ?? !READ_ONLY_ACTIONS.has(action);
  const payload = normalizeHardwarePayload(input.payload);
  const readinessGates = buildHardwareReadinessGates(ctx.now, device, action, snapshot);
  const plan = ctx.mutationPlane.createPlan({
    domain: 'hardware',
    actionId: 'physical-device-action',
    title: `Hardware: ${action} on ${device.label}`,
    summary: `Physical action preview ${action} on device ${device.id}.`,
    requestedBy: input.requestedBy || null,
    sourceSurface: input.sourceSurface || 'hardware-action-plane',
    riskLevel: actionRisk,
    approvalRequired,
    approvalReason: approvalRequired ? 'Physical action requires approval before affecting real hardware.'
      : 'Read-only action without mutable physical effect.',
    resourceImpact: {
      ramMb: 32,
      diskMb: 1,
      processCount: 0,
      externalExposure: device.providerId === 'mqtt' || device.providerId === 'home-assistant' ? 'local' : 'none',
      recurring: false,
      notes: [
        `provider=${device.providerId}`,
        `device=${device.id}`,
        `action=${action}`,
        'providers are not connected during preview',
      ],
    },
    readinessGates,
    validationPlan: [
      'Confirm the device allowlist.',
      'Confirm the emergency stop is inactive.',
      'Apply only after canonical approval.',
      'Verify the result through the provider or Watch Mode when available.',
    ],
    rollbackPlan: [
      'Use the emergency stop to block new physical actions.',
      'run inverse action only when it is allowlisted and approved.',
      'Record result audit.',
    ],
    payload: {
      providerId: device.providerId,
      deviceId: device.id,
      externalId: device.externalId,
      action,
      payload,
      riskLevel: actionRisk,
      actionFlow: ['preview', 'approval', 'apply', 'verify', 'audit'],
    },
    ttlMs: 6 * 60 * 60 * 1000,
  });
  const trustDecision = await ctx.trustDecision.evaluate({
    domain: 'hardware',
    actionId: 'physical-device-action',
    planId: plan.id,
    requestedBy: input.requestedBy || null,
    sourceSurface: input.sourceSurface || 'hardware-action-plane',
    riskLevel: actionRisk,
    approvalRequired,
    capabilityId: `hardware.${device.providerId}`,
    reason: 'Hardware Action Plane requires unified policy before any physical effect.',
    payload: {
      deviceId: device.id,
      providerId: device.providerId,
      action,
    },
    resourceImpact: plan.resourceImpact,
    approvalScope: input.approvalScope || (actionRisk === 'low' ? 'session' : 'once'),
  });
  const linkedPlan = trustDecision.permission
    ? ctx.mutationPlane.attachApproval(plan.id, {
      permissionId: trustDecision.permission.permission_id,
      status: trustDecision.decision === 'requires_approval' ? 'pending' : 'approved',
      reason: trustDecision.reason,
    })
    : plan;
  if (trustDecision.decision === 'blocked') {
    ctx.mutationPlane.markBlocked(linkedPlan.id, trustDecision.reason);
  }
  appendHardwarePolicyLedger(ctx, {
    status: trustDecision.decision === 'blocked' ? 'blocked' : 'previewed',
    providerId: device.providerId,
    deviceId: device.id,
    action,
    requestedBy: input.requestedBy || null,
    planId: linkedPlan.id,
    riskLevel: actionRisk,
    summary: trustDecision.reason,
  });
  appendHardwareAudit(ctx, {
    event: 'hardware.action.previewed',
    status: trustDecision.decision === 'blocked' ? 'blocked' : 'previewed',
    providerId: device.providerId,
    deviceId: device.id,
    action,
    requestedBy: input.requestedBy || null,
    planId: linkedPlan.id,
    summary: trustDecision.reason,
  });

  return {
    generatedAt: ctx.now().toISOString(),
    status: trustDecision.decision === 'blocked'
      ? 'blocked'
      : linkedPlan.status === 'waiting_approval'
        ? 'waiting_approval'
        : 'draft',
    ok: trustDecision.decision !== 'blocked',
    summary: trustDecision.reason,
    blockers: trustDecision.decision === 'blocked' ? [trustDecision.reason] : [],
    device,
    mutationPlan: trustDecision.decision === 'blocked'
      ? ctx.mutationPlane.readPlan(linkedPlan.id) || linkedPlan
      : linkedPlan,
    trustDecision,
    snapshot: await buildHardwareSnapshot(ctx),
  };
}

export async function approveHardwarePlan(
  ctx: HardwareActionContext,
  input: {
    planId: string;
    approvedBy?: string | null;
    scope?: 'once' | 'session' | 'host' | null;
  },
): Promise<ZavorthMutationPlan> {
  return ctx.mutationPlane.approvePlan(input.planId, {
    approvedBy: input.approvedBy || null,
    scope: input.scope || 'once',
  });
}

export async function applyHardwarePlan(
  ctx: HardwareActionContext,
  input: {
    planId: string;
    requestedBy?: string | null;
    dryRun?: boolean;
  },
): Promise<HardwareApplyPlanResult> {
  const plan = ctx.mutationPlane.readPlan(input.planId);
  const snapshot = await buildHardwareSnapshot(ctx, { includeHidden: true });
  if (!plan || plan.domain !== 'hardware') {
    return blockedHardwareApply(ctx, 'Hardware MutationPlan not found.', null, null, snapshot, null);
  }
  const payload = plan.payload || {};
  const deviceId = normalizeHardwareId(String(payload.deviceId || ''), 'device');
  const action = normalizeHardwareAction(String(payload.action || ''));
  const device = snapshot.devices.find((entry) => entry.id === deviceId) || null;
  const blockers = [
    ...resolveHardwareActionBlockers(device, action, snapshot),
    ...(plan.status === 'waiting_approval' ? ['Plan is still waiting for approval.'] : []),
    ...(plan.status === 'blocked' ? ['Plan is already blocked.'] : []),
    ...(plan.status === 'expired' ? ['Plan expired before apply.'] : []),
  ];
  if (!device || blockers.length > 0) {
    ctx.mutationPlane.markBlocked(plan.id, blockers[0] || 'Apply blocked.');
    appendHardwareAudit(ctx, {
      event: 'hardware.action.apply-blocked',
      status: 'blocked',
      providerId: device?.providerId || null,
      deviceId: device?.id || deviceId,
      action,
      requestedBy: input.requestedBy || null,
      planId: plan.id,
      summary: blockers[0] || 'Apply blocked.',
    });
    return blockedHardwareApply(ctx, blockers[0] || 'Apply blocked.', device, plan, await buildHardwareSnapshot(ctx), null, blockers);
  }
  if (input.dryRun === true) {
    const evidence = {
      ok: true,
      status: 'applied' as const,
      summary: 'Physical apply dry run: no provider call was executed.',
      data: { dryRun: true },
    };
    appendHardwareAudit(ctx, {
      event: 'hardware.action.apply-dry-run',
      status: 'noop',
      providerId: device.providerId,
      deviceId: device.id,
      action,
      requestedBy: input.requestedBy || null,
      planId: plan.id,
      summary: evidence.summary,
    });
    return {
      generatedAt: ctx.now().toISOString(),
      status: 'dry_run',
      ok: true,
      summary: evidence.summary,
      blockers: [],
      device,
      mutationPlan: plan,
      evidence,
      snapshot: await buildHardwareSnapshot(ctx),
    };
  }

  const provider = snapshot.providers.find((entry) => entry.id === device.providerId) || null;
  const adapter = provider ? resolveHardwareAdapter(ctx, provider.id) : null;
  if (!provider || !adapter) {
    const summary = `Provider ${device.providerId} does not have an active executor in this runtime.`;
    ctx.mutationPlane.markBlocked(plan.id, summary);
    appendHardwareAudit(ctx, {
      event: 'hardware.action.apply-blocked',
      status: 'blocked',
      providerId: device.providerId,
      deviceId: device.id,
      action,
      requestedBy: input.requestedBy || null,
      planId: plan.id,
      summary,
    });
    return blockedHardwareApply(ctx, summary, device, plan, await buildHardwareSnapshot(ctx), null, [summary]);
  }

  const evidence = await adapter.execute({
    provider,
    device,
    action,
    payload: normalizeHardwarePayload(payload.payload),
    requestedBy: input.requestedBy || null,
  });
  const verifyEvidence = evidence.ok && adapter.verify
    ? await adapter.verify({
      provider,
      device,
      action,
      payload: normalizeHardwarePayload(payload.payload),
    })
    : null;
  const finalEvidence = verifyEvidence || evidence;
  const status: HardwareApplyStatus = finalEvidence.ok
    ? finalEvidence.verified || finalEvidence.status === 'verified' ? 'verified' : 'applied'
    : finalEvidence.status === 'blocked' ? 'blocked' : 'failed';
  if (finalEvidence.ok) {
    ctx.mutationPlane.markApplied(plan.id, finalEvidence.summary, [action]);
  } else {
    ctx.mutationPlane.markBlocked(plan.id, finalEvidence.summary);
  }
  appendHardwarePolicyLedger(ctx, {
    status: finalEvidence.ok ? 'applied' : 'blocked',
    providerId: device.providerId,
    deviceId: device.id,
    action,
    requestedBy: input.requestedBy || null,
    planId: plan.id,
    riskLevel: resolveHardwareActionRisk(device, action),
    summary: finalEvidence.summary,
  });
  appendHardwareAudit(ctx, {
    event: 'hardware.action.applied',
    status: finalEvidence.ok ? (status === 'verified' ? 'verified' : 'applied') : 'blocked',
    providerId: device.providerId,
    deviceId: device.id,
    action,
    requestedBy: input.requestedBy || null,
    planId: plan.id,
    summary: finalEvidence.summary,
  });
  return {
    generatedAt: ctx.now().toISOString(),
    status,
    ok: finalEvidence.ok,
    summary: finalEvidence.summary,
    blockers: finalEvidence.ok ? [] : [finalEvidence.summary],
    device,
    mutationPlan: ctx.mutationPlane.readPlan(plan.id) || plan,
    evidence: finalEvidence,
    snapshot: await buildHardwareSnapshot(ctx),
  };
}

function resolveHardwareAdapter(ctx: HardwareActionContext, providerId: HardwareProviderId): HardwareProviderAdapter | null {
  if (ctx.providerAdapters[providerId]) {
    return ctx.providerAdapters[providerId] || null;
  }
  if (providerId === 'home-assistant') {
    return {
      execute: async ({ device, action, payload }) => {
        const result = await new HomeAssistantBridge().execute({
          entity_id: device.externalId || device.id,
          action: toHomeAssistantAction(action),
          attributes: payload,
        });
        return {
          ok: result.success === true,
          status: result.success === true ? 'applied' : 'failed',
          summary: cleanHardwareText(result.message, 'Home Assistant returned without summary.'),
          data: result.data as Record<string, unknown> | null,
        };
      },
    };
  }
  if (providerId === 'mqtt') {
    return {
      execute: async ({ device, action, payload }) => {
        const payloadValue = payload.payload ?? payload.value ?? action;
        const result = await new MQTTPublisher().execute({
          broker: String(payload.broker || ctx.env.ZAVORTH_MQTT_BROKER || ctx.env.MQTT_BROKER || 'mqtt://localhost:1883'),
          topic: String(payload.topic || device.externalId || device.id),
          payload: typeof payloadValue === 'string' ? payloadValue : JSON.stringify(payloadValue),
          qos: Number(payload.qos || 0),
        });
        return {
          ok: result.success === true,
          status: result.success === true ? 'applied' : 'failed',
          summary: cleanHardwareText(result.message, 'MQTT returned without summary.'),
          data: result.data as Record<string, unknown> | null,
        };
      },
    };
  }
  return null;
}

function blockedHardwareApply(
  ctx: HardwareActionContext,
  summary: string,
  device: HardwareDeviceView | null,
  mutationPlan: ZavorthMutationPlan | null,
  snapshot: HardwareActionPlaneSnapshot,
  evidence: HardwareProviderActionEvidence | null,
  blockers: string[] = [summary],
): HardwareApplyPlanResult {
  return {
    generatedAt: ctx.now().toISOString(),
    status: 'blocked',
    ok: false,
    summary,
    blockers,
    device,
    mutationPlan,
    evidence,
    snapshot,
  };
}
