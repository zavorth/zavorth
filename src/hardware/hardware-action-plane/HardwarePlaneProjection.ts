/**
 * Hardware action plane projection.
 *
 * Read-only projection of the hardware action plane: provider views with
 * env-derived configuration/blocking status, device views with mutation-mode
 * attribution, action blockers, posture resolution, suggested next actions
 * and the full operator snapshot (including pending mutation plans).
 */

import type { ZavorthMutationPlan } from '../../contracts/runtime/ZavorthMutationPlaneContract.js';
import {
  HARDWARE_PROVIDERS,
  READ_ONLY_ACTIONS,
  type HardwareActionContext,
  type HardwareActionPlaneSnapshot,
  type HardwareDeviceRecord,
  type HardwareDeviceView,
  type HardwareProviderId,
  type HardwareProviderStatus,
  type HardwareProviderView,
} from './HardwareActionPlaneTypes.js';
import { cleanHardwareText } from './HardwareNormalizationSupport.js';
import { readHardwareState } from './HardwareStateStore.js';

export function buildHardwareProviders(ctx: HardwareActionContext): HardwareProviderView[] {
  return HARDWARE_PROVIDERS.map((entry) => {
    const configured = isHardwareProviderConfigured(ctx, entry.id);
    const blocked = isHardwareProviderBlocked(ctx, entry.id);
    const status: HardwareProviderStatus = blocked ? 'blocked' : configured ? 'configured' : 'dormant';
    const blockers = blocked
      ? [`Provider ${entry.id} blocked by policy/env.`]
      : configured ? [] : [`Provider ${entry.id} is dormant; configure credentials/endpoint before real apply.`];
    return {
      ...entry,
      status,
      configured,
      startsOnRead: false as const,
      summary: configured ? `${entry.label} configured for apply under approval; status reads do not connect.`
        : `${entry.label} dormant; available as a plan provider without automatic boot.`,
      blockers,
    };
  });
}

function isHardwareProviderConfigured(ctx: HardwareActionContext, providerId: HardwareProviderId): boolean {
  if (providerId === 'home-assistant') {
    return Boolean(cleanHardwareText(ctx.env.HOME_ASSISTANT_URL, '') && cleanHardwareText(ctx.env.HOME_ASSISTANT_TOKEN, ''));
  }
  if (providerId === 'mqtt') {
    return Boolean(cleanHardwareText(ctx.env.ZAVORTH_MQTT_BROKER || ctx.env.MQTT_BROKER, ''));
  }
  if (providerId === 'webhook') {
    return Boolean(cleanHardwareText(ctx.env.ZAVORTH_HARDWARE_WEBHOOK_ALLOWLIST, ''));
  }
  if (providerId === 'node-host') {
    return cleanHardwareText(ctx.env.ZAVORTH_NODE_MESH_ENABLED, '').toLowerCase() === 'true';
  }
  return false;
}

function isHardwareProviderBlocked(ctx: HardwareActionContext, providerId: HardwareProviderId): boolean {
  const value = cleanHardwareText(ctx.env[`ZAVORTH_HARDWARE_${providerId.replaceAll('-', '_').toUpperCase()}_DISABLED`], '');
  return value === '1' || value.toLowerCase() === 'true';
}

export function toHardwareDeviceView(
  device: HardwareDeviceRecord,
  providers: HardwareProviderView[],
): HardwareDeviceView {
  const provider = providers.find((entry) => entry.id === device.providerId);
  const mutationMode: HardwareDeviceView['mutationMode'] = device.visibility === 'hidden'
    ? 'hidden'
    : device.allowlisted ? 'mutable' : 'read_only';
  const blockers = [
    ...(device.allowlisted ? [] : ['Device not allowlisted; mutation blocked.']),
    ...(device.visibility === 'hidden' ? ['Device oculto para mutation e snapshot default.'] : []),
    ...(provider?.status === 'blocked' ? [`Provider ${device.providerId} is blocked.`] : []),
  ];
  return {
    ...device,
    mutationMode,
    providerStatus: provider?.status || 'dormant',
    operatorSummary: `${device.label} (${device.type}) em ${device.location || 'local n/d'} via ${device.providerId}; modo=${mutationMode}.`,
    blockers,
  };
}

export function resolveHardwareActionBlockers(
  device: HardwareDeviceView | null,
  action: string,
  snapshot: HardwareActionPlaneSnapshot,
): string[] {
  if (!device) {
    return ['Physical device not found.'];
  }
  const blockers = [];
  if (snapshot.emergencyStop.active) {
    blockers.push(`Emergency stop active: ${snapshot.emergencyStop.reason || 'actions physicals blocked'}.`);
  }
  if (device.visibility === 'hidden') {
    blockers.push('Device is hidden and does not accept mutation.');
  }
  if (!device.allowlisted && !READ_ONLY_ACTIONS.has(action)) {
    blockers.push('Devices that are not allowlisted stay read-only for physical mutations.');
  }
  if (!device.allowedActions.includes(action) && !READ_ONLY_ACTIONS.has(action)) {
    blockers.push(`Action ${action} is not in the device allowlist.`);
  }
  if (device.providerStatus === 'blocked') {
    blockers.push(`Provider ${device.providerId} is blocked.`);
  }
  return blockers;
}

export function resolveHardwarePosture(input: {
  emergencyStopActive: boolean;
  pendingHardwarePlans: number;
  autoPausedAutomations: number;
  devices: HardwareDeviceView[];
}): HardwareActionPlaneSnapshot['summary']['posture'] {
  if (input.emergencyStopActive) {
    return 'critical';
  }
  if (input.autoPausedAutomations > 0 || input.pendingHardwarePlans > 0) {
    return 'attention';
  }
  const highRiskMutable = input.devices.some((entry) => entry.allowlisted && (entry.riskLevel === 'high' || entry.riskLevel === 'critical'));
  return highRiskMutable ? 'attention' : 'healthy';
}

export function buildHardwareSuggestedActions(
  summary: HardwareActionPlaneSnapshot['summary'],
  devices: HardwareDeviceView[],
  providers: HardwareProviderView[],
): HardwareActionPlaneSnapshot['actions'] {
  const actions: HardwareActionPlaneSnapshot['actions'] = [];
  if (summary.emergencyStopActive) {
    actions.push({
      id: 'review-emergency-stop',
      label: 'review emergency stop before any apply',
      command: 'npm run ops:hardware -- --json',
      severity: 'critical',
      reason: 'Emergency stop is bloqueando new actions physicals.',
    });
  }
  if (devices.length === 0) {
    actions.push({
      id: 'register-first-device',
      label: 'Register the first device in read-only mode',
      command: 'npm run ops:hardware -- --register-device --device light.sala --provider home-assistant --type light --actions turn_on,turn_off',
      severity: 'info',
      reason: 'No physical device was registered in the action plane.',
    });
  }
  const dormantProviders = providers.filter((entry) => entry.status === 'dormant').length;
  if (dormantProviders > 0) {
    actions.push({
      id: 'configure-provider-allowlist',
      label: 'Configure provider only when real apply will be used',
      command: 'npm run ops:hardware',
      severity: 'warn',
      reason: `${dormantProviders} dormant provider(s); this is expected when idle.`,
    });
  }
  if (summary.pendingHardwarePlans > 0) {
    actions.push({
      id: 'review-hardware-plans',
      label: 'review pending physical plans',
      command: 'npm run ops:hardware:json',
      severity: 'warn',
      reason: 'There are hardware MutationPlans waiting for approval/application.',
    });
  }
  return actions.slice(0, 6);
}

export function listPendingHardwarePlans(ctx: HardwareActionContext, limit: number): ZavorthMutationPlan[] {
  try {
    return ctx.mutationPlane.listPlans({ limit: Math.max(limit, 20), includeExpired: false })
      .filter((entry) => entry.domain === 'hardware' && (entry.status === 'waiting_approval' || entry.status === 'approved' || entry.status === 'draft'))
      .slice(0, limit);
  } catch (error: unknown) {return [];
  }
}

export async function buildHardwareSnapshot(
  ctx: HardwareActionContext,
  input: { includeHidden?: boolean; limit?: number } = {},
): Promise<HardwareActionPlaneSnapshot> {
  const limit = Math.max(1, Math.min(Number(input.limit || 12), 50));
  const state = readHardwareState(ctx);
  const providers = buildHardwareProviders(ctx);
  const devices = Object.values(state.devices)
    .map((entry) => toHardwareDeviceView(entry, providers))
    .filter((entry) => input.includeHidden === true || entry.visibility !== 'hidden')
    .sort((a, b) => a.id.localeCompare(b.id));
  const pendingPlans = listPendingHardwarePlans(ctx, limit);
  const automationGuards = Object.values(state.failureGuards)
    .sort((a, b) => String(b.lastFailureAt || '').localeCompare(String(a.lastFailureAt || '')));
  const visibleDevices = devices.filter((entry) => entry.visibility !== 'hidden').length;
  const readOnlyDevices = devices.filter((entry) => entry.mutationMode === 'read_only').length;
  const autoPausedAutomations = automationGuards.filter((entry) => entry.autoPaused).length;
  const emergencyStopActive = state.emergencyStop.active === true;
  const summary = {
    posture: resolveHardwarePosture({
      emergencyStopActive,
      pendingHardwarePlans: pendingPlans.length,
      autoPausedAutomations,
      devices,
    }),
    providers: providers.length,
    configuredProviders: providers.filter((entry) => entry.configured).length,
    devices: devices.length,
    visibleDevices,
    allowlistedDevices: devices.filter((entry) => entry.allowlisted).length,
    readOnlyDevices,
    hiddenDevices: Object.values(state.devices).filter((entry) => entry.visibility === 'hidden').length,
    pendingHardwarePlans: pendingPlans.length,
    emergencyStopActive,
    autoPausedAutomations,
    heavyRuntimesStarted: false as const,
  };
  const actions = buildHardwareSuggestedActions(summary, devices, providers);
  return {
    generatedAt: ctx.now().toISOString(),
    workspaceRoot: ctx.workspaceRoot,
    summary,
    policy: {
      actionFlow: ['preview', 'approval', 'apply', 'verify', 'audit'],
      providersStartOnRead: false,
      allowlistRequiredForMutation: true,
      nonAllowlistedDefault: 'read-only',
      emergencyStopBlocksPhysicalActions: true,
      physicalAutomationsAutoPauseAfterFailures: true,
      trustPlaneDomain: 'hardware',
      watchModeVerification: 'optional-after-approval',
      federatedMeshDelegation: 'node-host-provider',
    },
    providers,
    devices,
    emergencyStop: { ...state.emergencyStop },
    automationGuards,
    pendingPlans,
    audit: state.audit.slice(0, limit),
    actions,
    narrative: {
      headline: 'Hardware Awareness, IoT e Domotica',
      operatorSummary:
        `${summary.providers} provider(s), ${summary.devices} device(s), ${summary.allowlistedDevices} allowlisted, `
        + `${summary.pendingHardwarePlans} pending physical plan(s), emergency stop=${summary.emergencyStopActive ? 'active' : 'inactive'}, `
        + `heavy runtime started=${summary.heavyRuntimesStarted ? 'yes' : 'no'}.`,
      nextAction: actions[0]?.label || 'Register devices explicitly before allowing any physical mutation.',
    },
  };
}
