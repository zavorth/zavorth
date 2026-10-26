/**
 * Hardware action plane normalization support.
 *
 * Pure normalization and policy helpers shared across the hardware action
 * plane modules: provider/device/visibility/action normalization, risk
 * ranking, audit-status normalization, identifier/text cleaning, Home
 * Assistant action mapping and readiness-gate construction. No state, no IO.
 */

import type {
  ZavorthMutationRiskLevel,
  ZavorthReadinessGate,
} from '../../contracts/runtime/ZavorthMutationPlaneContract.js';
import {
  HIGH_RISK_ACTIONS,
  READ_ONLY_ACTIONS,
  type HardwareActionPlaneSnapshot,
  type HardwareAuditEntry,
  type HardwareDeviceType,
  type HardwareDeviceView,
  type HardwareProviderId,
  type HardwareDeviceVisibility,
} from './HardwareActionPlaneTypes.js';

export function normalizeHardwareProviderId(value: unknown): HardwareProviderId {
  const normalized = String(value || '').trim().toLowerCase();
  if (
    normalized === 'home-assistant'
    || normalized === 'mqtt'
    || normalized === 'webhook'
    || normalized === 'serial'
    || normalized === 'hid'
    || normalized === 'node-host'
  ) {
    return normalized;
  }
  return 'webhook';
}

export function normalizeHardwareDeviceType(value: unknown): HardwareDeviceType {
  const normalized = String(value || '').trim().toLowerCase();
  if (
    normalized === 'light'
    || normalized === 'sensor'
    || normalized === 'switch'
    || normalized === 'climate'
    || normalized === 'lock'
    || normalized === 'cover'
    || normalized === 'media'
    || normalized === 'camera'
    || normalized === 'nas'
    || normalized === 'printer'
    || normalized === 'ups'
    || normalized === 'script'
    || normalized === 'generic'
  ) {
    return normalized;
  }
  return 'generic';
}

export function normalizeHardwareVisibility(value: unknown, allowlisted: boolean): HardwareDeviceVisibility {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'visible' || normalized === 'read-only' || normalized === 'hidden') {
    return normalized;
  }
  return allowlisted ? 'visible' : 'read-only';
}

export function normalizeHardwareActions(value: unknown, type: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string' ? value.split(',') : [];
  const actions = raw.map((entry) => normalizeHardwareAction(String(entry))).filter(Boolean);
  if (actions.length > 0) {
    return [...new Set(actions)].slice(0, 30);
  }
  const deviceType = normalizeHardwareDeviceType(type);
  if (deviceType === 'light' || deviceType === 'switch') {
    return ['turn_on', 'turn_off', 'toggle', 'read_state'];
  }
  if (deviceType === 'lock') {
    return ['lock', 'read_state'];
  }
  if (deviceType === 'sensor' || deviceType === 'ups' || deviceType === 'camera') {
    return ['read_state', 'device.info'];
  }
  return ['read_state'];
}

export function normalizeHardwarePayload(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? { ...value as Record<string, unknown> }
    : {};
}

export function normalizeHardwareRisk(value: unknown): ZavorthMutationRiskLevel {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'low' || normalized === 'medium' || normalized === 'high' || normalized === 'critical') {
    return normalized;
  }
  return 'medium';
}

export function maxHardwareRisk(a: ZavorthMutationRiskLevel, b: ZavorthMutationRiskLevel): ZavorthMutationRiskLevel {
  const rank: Record<ZavorthMutationRiskLevel, number> = {
    low: 1,
    medium: 2,
    high: 3,
    critical: 4,
  };
  return rank[a] >= rank[b] ? a : b;
}

export function normalizeHardwareAuditStatus(value: unknown): HardwareAuditEntry['status'] {
  const normalized = String(value || '').trim().toLowerCase();
  if (
    normalized === 'previewed'
    || normalized === 'applied'
    || normalized === 'blocked'
    || normalized === 'verified'
    || normalized === 'auto_paused'
    || normalized === 'emergency_stop'
    || normalized === 'noop'
  ) {
    return normalized;
  }
  return 'noop';
}

export function normalizeHardwareAction(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.:-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || 'read_state';
}

export function normalizeHardwareId(value: unknown, fallback: string): string {
  const normalized = String(value || '').trim().replace(/[^A-Za-z0-9_.:-]+/g, '-').replace(/^-+|-+$/g, '');
  return normalized || fallback;
}

export function cleanHardwareText(value: unknown, fallback: string): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

export function nullableHardwareText(value: unknown): string | null {
  const text = String(value ?? '').trim();
  return text || null;
}

export function toHomeAssistantAction(action: string): string {
  const normalized = normalizeHardwareAction(action);
  if (normalized.includes('.')) {
    return normalized.split('.').pop() || normalized;
  }
  return normalized;
}

export function resolveHardwareActionRisk(
  device: { riskLevel: ZavorthMutationRiskLevel },
  action: string,
): ZavorthMutationRiskLevel {
  const actionRisk: ZavorthMutationRiskLevel = HIGH_RISK_ACTIONS.has(action) ? 'high'
    : READ_ONLY_ACTIONS.has(action) ? 'low' : 'medium';
  return maxHardwareRisk(device.riskLevel, actionRisk);
}

export function buildHardwareReadinessGates(
  now: () => Date,
  device: HardwareDeviceView,
  action: string,
  snapshot: HardwareActionPlaneSnapshot,
): ZavorthReadinessGate[] {
  const allowed = device.allowedActions.includes(action) || READ_ONLY_ACTIONS.has(action);
  return [
    {
      id: 'hardware-device-allowlisted',
      status: device.allowlisted || READ_ONLY_ACTIONS.has(action) ? 'passed' : 'blocked',
      canProceed: device.allowlisted || READ_ONLY_ACTIONS.has(action),
      scope: device.id,
      reasons: [
        device.allowlisted ? 'Device tem allowlist explicit.'
          : 'Device read-only; only reads are allowed.',
      ],
      warnings: [],
      blockers: device.allowlisted || READ_ONLY_ACTIONS.has(action) ? [] : ['Device without allowlist para mutation physical.'],
      checkedAt: now().toISOString(),
    },
    {
      id: 'hardware-action-allowed',
      status: allowed ? 'passed' : 'blocked',
      canProceed: allowed,
      scope: `${device.id}:${action}`,
      reasons: [allowed ? 'Action is in the allowlist.' : `Action ${action} is not allowed for the device.`],
      warnings: [],
      blockers: allowed ? [] : [`Action ${action} is not allowed for the device.`],
      checkedAt: now().toISOString(),
    },
    {
      id: 'hardware-emergency-stop',
      status: snapshot.emergencyStop.active ? 'blocked' : 'passed',
      canProceed: !snapshot.emergencyStop.active,
      scope: 'hardware-action-plane',
      reasons: [snapshot.emergencyStop.active ? 'Emergency stop active blocks efeitos physicals.' : 'Emergency stop inactive.'],
      warnings: [],
      blockers: snapshot.emergencyStop.active ? ['Emergency stop active.'] : [],
      checkedAt: now().toISOString(),
    },
    {
      id: 'hardware-provider-dormant-on-preview',
      status: 'passed',
      canProceed: true,
      scope: device.providerId,
      reasons: ['Preview does not connect providers or start a heavy runtime.'],
      warnings: [],
      blockers: [],
      checkedAt: now().toISOString(),
    },
  ];
}
