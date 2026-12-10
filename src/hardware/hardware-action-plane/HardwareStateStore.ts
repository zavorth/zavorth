/**
 * Hardware action plane state store.
 *
 * Durable state persistence for the hardware action plane (JSON state file:
 * emergency stop, device registry, failure guards, audit log), state
 * normalization on read/write, audit append and the trust-plane policy ledger
 * projection. All functions are pure over the shared action context.
 */

import path from 'path';
import crypto from 'crypto';
import type {
  ZavorthMutationRiskLevel,
} from '../../contracts/runtime/ZavorthMutationPlaneContract.js';
import type { HardwareActionContext } from './HardwareActionPlaneTypes.js';
import type {
  HardwareActionPlaneState,
  HardwareAuditEntry,
  HardwareAutomationFailureGuard,
  HardwareDeviceRecord,
} from './HardwareActionPlaneTypes.js';
import {
  cleanHardwareText,
  normalizeHardwareActions,
  normalizeHardwareAuditStatus,
  normalizeHardwareDeviceType,
  normalizeHardwareId,
  normalizeHardwareProviderId,
  normalizeHardwareRisk,
  normalizeHardwareVisibility,
  nullableHardwareText,
} from './HardwareNormalizationSupport.js';
import { logger } from '../../logger.js';

export function readHardwareState(ctx: HardwareActionContext): HardwareActionPlaneState {
  if (!ctx.existsSync(ctx.stateFile)) {
    return defaultHardwareState();
  }
  try {
    const parsed = JSON.parse(String(ctx.readFileSync(ctx.stateFile, 'utf8') || '{}')) as Partial<HardwareActionPlaneState>;
    return normalizeHardwareState(ctx, parsed);
  } catch (error: unknown) {return defaultHardwareState();
  }
}

export function writeHardwareState(ctx: HardwareActionContext, state: HardwareActionPlaneState): void {
  const normalized = normalizeHardwareState(ctx, {
    ...state,
    updatedAt: ctx.now().toISOString(),
  });
  ctx.mkdirSync(path.dirname(ctx.stateFile), { recursive: true });
  ctx.writeFileSync(ctx.stateFile, JSON.stringify(normalized, null, 2), 'utf8');
}

export function defaultHardwareState(): HardwareActionPlaneState {
  return {
    version: 1,
    updatedAt: null,
    emergencyStop: {
      active: false,
      reason: null,
      activatedAt: null,
      activatedBy: null,
      clearedAt: null,
      clearedBy: null,
    },
    devices: {},
    failureGuards: {},
    audit: [],
  };
}

export function normalizeHardwareState(
  ctx: HardwareActionContext,
  input: Partial<HardwareActionPlaneState>,
): HardwareActionPlaneState {
  const fallback = defaultHardwareState();
  const devices = Object.fromEntries(
    Object.values(input.devices || {})
      .map((entry) => normalizeHardwareDeviceEntry(entry))
      .filter((entry): entry is HardwareDeviceRecord => Boolean(entry))
      .map((entry) => [entry.id, entry]),
  );
  const failureGuards = Object.fromEntries(
    Object.values(input.failureGuards || {})
      .map((entry) => normalizeHardwareFailureGuardEntry(entry))
      .filter((entry): entry is HardwareAutomationFailureGuard => Boolean(entry))
      .map((entry) => [entry.automationId, entry]),
  );
  return {
    version: 1,
    updatedAt: nullableHardwareText(input.updatedAt),
    emergencyStop: {
      ...fallback.emergencyStop,
      ...(input.emergencyStop || {}),
      active: input.emergencyStop?.active === true,
      reason: nullableHardwareText(input.emergencyStop?.reason),
      activatedAt: nullableHardwareText(input.emergencyStop?.activatedAt),
      activatedBy: nullableHardwareText(input.emergencyStop?.activatedBy),
      clearedAt: nullableHardwareText(input.emergencyStop?.clearedAt),
      clearedBy: nullableHardwareText(input.emergencyStop?.clearedBy),
    },
    devices,
    failureGuards,
    audit: Array.isArray(input.audit)
      ? input.audit.map((entry) => normalizeHardwareAuditEntry(ctx, entry)).filter((entry): entry is HardwareAuditEntry => Boolean(entry)).slice(0, 200)
      : [],
  };
}

function normalizeHardwareDeviceEntry(entry: unknown): HardwareDeviceRecord | null {
  const raw = entry as Partial<HardwareDeviceRecord>;
  const id = normalizeHardwareId(raw?.id, '');
  if (!id) {
    return null;
  }
  const allowlisted = raw.allowlisted === true;
  return {
    id,
    label: cleanHardwareText(raw.label, id),
    providerId: normalizeHardwareProviderId(raw.providerId),
    externalId: nullableHardwareText(raw.externalId),
    type: normalizeHardwareDeviceType(raw.type),
    location: nullableHardwareText(raw.location),
    riskLevel: normalizeHardwareRisk(raw.riskLevel),
    allowlisted,
    visibility: normalizeHardwareVisibility(raw.visibility, allowlisted),
    allowedActions: normalizeHardwareActions(raw.allowedActions, raw.type),
    lastSeenAt: nullableHardwareText(raw.lastSeenAt),
    notes: Array.isArray(raw.notes) ? raw.notes.map((note) => cleanHardwareText(note, '')).filter(Boolean).slice(0, 12) : [],
    metadata: raw.metadata && typeof raw.metadata === 'object' ? { ...raw.metadata } : {},
  };
}

function normalizeHardwareFailureGuardEntry(entry: unknown): HardwareAutomationFailureGuard | null {
  const raw = entry as Partial<HardwareAutomationFailureGuard>;
  const automationId = normalizeHardwareId(raw?.automationId, '');
  if (!automationId) {
    return null;
  }
  const threshold = Math.max(1, Math.min(Number(raw.threshold || 3), 10));
  const failures = Math.max(0, Math.floor(Number(raw.failures || 0)));
  return {
    automationId,
    deviceId: nullableHardwareText(raw.deviceId),
    failures,
    threshold,
    lastFailureAt: nullableHardwareText(raw.lastFailureAt),
    autoPaused: raw.autoPaused === true || failures >= threshold,
    pausedAt: nullableHardwareText(raw.pausedAt),
    reason: nullableHardwareText(raw.reason),
  };
}

function normalizeHardwareAuditEntry(ctx: HardwareActionContext, entry: unknown): HardwareAuditEntry | null {
  const raw = entry as Partial<HardwareAuditEntry>;
  const event = cleanHardwareText(raw?.event, '');
  if (!event) {
    return null;
  }
  return {
    id: cleanHardwareText(raw.id, buildHardwareAuditId(ctx, event)),
    at: cleanHardwareText(raw.at, ctx.now().toISOString()),
    event,
    status: normalizeHardwareAuditStatus(raw.status),
    providerId: raw.providerId ? normalizeHardwareProviderId(raw.providerId) : null,
    deviceId: nullableHardwareText(raw.deviceId),
    action: nullableHardwareText(raw.action),
    requestedBy: nullableHardwareText(raw.requestedBy),
    planId: nullableHardwareText(raw.planId),
    summary: cleanHardwareText(raw.summary, event),
  };
}

export function appendHardwareAudit(
  ctx: HardwareActionContext,
  input: Omit<HardwareAuditEntry, 'id' | 'at'>,
): HardwareAuditEntry {
  const state = readHardwareState(ctx);
  const entry = appendHardwareAuditToState(ctx, state, input);
  writeHardwareState(ctx, state);
  return entry;
}

export function appendHardwareAuditToState(
  ctx: HardwareActionContext,
  state: HardwareActionPlaneState,
  input: Omit<HardwareAuditEntry, 'id' | 'at'>,
): HardwareAuditEntry {
  const entry: HardwareAuditEntry = {
    id: buildHardwareAuditId(ctx, input.event),
    at: ctx.now().toISOString(),
    event: cleanHardwareText(input.event, 'hardware.event'),
    status: normalizeHardwareAuditStatus(input.status),
    providerId: input.providerId ? normalizeHardwareProviderId(input.providerId) : null,
    deviceId: nullableHardwareText(input.deviceId),
    action: nullableHardwareText(input.action),
    requestedBy: nullableHardwareText(input.requestedBy),
    planId: nullableHardwareText(input.planId),
    summary: cleanHardwareText(input.summary, input.event),
  };
  state.audit = [entry, ...state.audit].slice(0, 200);
  return entry;
}

export function appendHardwarePolicyLedger(
  ctx: HardwareActionContext,
  input: {
    status: 'previewed' | 'applied' | 'blocked';
    providerId: string;
    deviceId: string;
    action: string;
    requestedBy: string | null;
    planId: string | null;
    riskLevel: ZavorthMutationRiskLevel;
    summary: string;
  },
): void {
  try {
    ctx.policyLedger.append({
      domain: 'hardware',
      actionId: input.action,
      requestedBy: input.requestedBy,
      sourceSurface: 'hardware-action-plane',
      status: input.status,
      riskLevel: input.riskLevel,
      approvalScope: input.riskLevel === 'low' ? 'session' : 'once',
      planId: input.planId,
      permissionId: null,
      summary: input.summary,
      diff: [
        {
          path: `hardware.devices.${input.deviceId}`,
          before: 'preview',
          after: input.status,
          summary: `${input.providerId}:${input.action}`,
          riskLevel: input.riskLevel,
          reversible: false,
        },
      ],
      rollback: {
        available: false,
        reason: 'Physical rollback depends on an allowlisted inverse action and new approval.',
      },
      result: input.summary,
    });
  } catch (error: unknown) { logger.debug('The ledger must not block emergency stop or local blocking.', error); }
}

function buildHardwareAuditId(ctx: HardwareActionContext, event: string): string {
  const hash = crypto.createHash('sha1')
    .update(`${ctx.now().toISOString()}:${event}:${Math.random().toString(36)}`)
    .digest('hex')
    .slice(0, 12);
  return `hardware-audit-${hash}`;
}
