/**
 * Hardware action plane safety controls.
 *
 * The operator-facing safety surface of the hardware action plane: emergency
 * stop activation/clearing (blocks every physical action while active) and
 * the per-automation failure guard with auto-pause after repeated physical
 * failures. Every transition is persisted and audited.
 */

import type {
  HardwareActionContext,
  HardwareAutomationFailureGuard,
  HardwareEmergencyStop,
} from './HardwareActionPlaneTypes.js';
import {
  cleanHardwareText,
  normalizeHardwareId,
  nullableHardwareText,
} from './HardwareNormalizationSupport.js';
import {
  appendHardwareAuditToState,
  readHardwareState,
  writeHardwareState,
} from './HardwareStateStore.js';

export function activateHardwareEmergencyStop(
  ctx: HardwareActionContext,
  input: {
    reason?: string | null;
    requestedBy?: string | null;
  } = {},
): HardwareEmergencyStop {
  const state = readHardwareState(ctx);
  state.emergencyStop = {
    active: true,
    reason: cleanHardwareText(input.reason, 'Emergency stop manual ativado.'),
    activatedAt: ctx.now().toISOString(),
    activatedBy: nullableHardwareText(input.requestedBy),
    clearedAt: null,
    clearedBy: null,
  };
  appendHardwareAuditToState(ctx, state, {
    event: 'hardware.emergency-stop.activated',
    status: 'emergency_stop',
    providerId: null,
    deviceId: null,
    action: 'emergency-stop',
    requestedBy: input.requestedBy || null,
    planId: null,
    summary: state.emergencyStop.reason || 'Emergency stop ativado.',
  });
  writeHardwareState(ctx, state);
  return { ...state.emergencyStop };
}

export function clearHardwareEmergencyStop(
  ctx: HardwareActionContext,
  input: {
    requestedBy?: string | null;
    reason?: string | null;
  } = {},
): HardwareEmergencyStop {
  const state = readHardwareState(ctx);
  state.emergencyStop = {
    ...state.emergencyStop,
    active: false,
    clearedAt: ctx.now().toISOString(),
    clearedBy: nullableHardwareText(input.requestedBy),
    reason: cleanHardwareText(input.reason, state.emergencyStop.reason || 'Emergency stop limpo.'),
  };
  appendHardwareAuditToState(ctx, state, {
    event: 'hardware.emergency-stop.cleared',
    status: 'noop',
    providerId: null,
    deviceId: null,
    action: 'clear-emergency-stop',
    requestedBy: input.requestedBy || null,
    planId: null,
    summary: state.emergencyStop.reason || 'Emergency stop limpo.',
  });
  writeHardwareState(ctx, state);
  return { ...state.emergencyStop };
}

export function recordHardwareAutomationFailure(
  ctx: HardwareActionContext,
  input: {
    automationId: string;
    deviceId?: string | null;
    reason?: string | null;
    threshold?: number | null;
  },
): HardwareAutomationFailureGuard {
  const state = readHardwareState(ctx);
  const automationId = normalizeHardwareId(input.automationId, 'automation');
  const threshold = Math.max(1, Math.min(Number(input.threshold || 3), 10));
  const previous = state.failureGuards[automationId] || {
    automationId,
    deviceId: nullableHardwareText(input.deviceId),
    failures: 0,
    threshold,
    lastFailureAt: null,
    autoPaused: false,
    pausedAt: null,
    reason: null,
  };
  const failures = previous.failures + 1;
  const autoPaused = previous.autoPaused || failures >= threshold;
  const guard: HardwareAutomationFailureGuard = {
    automationId,
    deviceId: nullableHardwareText(input.deviceId) || previous.deviceId,
    failures,
    threshold,
    lastFailureAt: ctx.now().toISOString(),
    autoPaused,
    pausedAt: autoPaused ? previous.pausedAt || ctx.now().toISOString() : null,
    reason: cleanHardwareText(input.reason, previous.reason || 'Physical automation failed.'),
  };
  state.failureGuards[automationId] = guard;
  appendHardwareAuditToState(ctx, state, {
    event: autoPaused ? 'hardware.automation.auto-paused' : 'hardware.automation.failure',
    status: autoPaused ? 'auto_paused' : 'blocked',
    providerId: null,
    deviceId: guard.deviceId,
    action: 'automation-failure',
    requestedBy: null,
    planId: null,
    summary: autoPaused ? `Automation ${automationId} paused after ${failures} failure(s).`
      : `Failure ${failures}/${threshold} recorded for automation ${automationId}.`,
  });
  writeHardwareState(ctx, state);
  return guard;
}
