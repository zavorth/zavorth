import { config } from '../../config/index.js';
import type { SystemSupervisorActionRecord } from '../../contracts/SystemSupervisorContract.js';
import { logger } from '../../logger.js';
import type {
ExecuteSmokeAction,
  ExecuteSmokeActionInput,
  SmokeGatewayLike,
  SystemSupervisorSmokeCapability,
  SystemSupervisorSmokeItem,
} from './smokeTypes.js';

export function createSmokeActionExecutor(gateway: SmokeGatewayLike): ExecuteSmokeAction {
  return async (input: ExecuteSmokeActionInput): Promise<SystemSupervisorActionRecord> => {
    return await gateway.execute({
      capability: input.capability,
      profile: input.profile,
      autonomyLevel: input.autonomyLevel,
      approved: input.approved,
      dryRun: false,
      timeoutMs: input.timeoutMs,
      objective: input.objective,
      command: input.command,
      requestedBy: 'system-overlord-smoke',
      surface: 'ops-smoke',
      workspace: config.projectRoot,
      metadata: {
        smoke: true,
      },
    });
  };
}

export function failFromSmokeAction(
  capability: SystemSupervisorSmokeCapability,
  action: SystemSupervisorActionRecord,
  summary: string,
): SystemSupervisorSmokeItem {
  return {
    capability,
    status: 'failed',
    actionId: action.actionId,
    runtimeTarget: action.decision.runtimeTarget,
    summary,
    detail: String(action.stderr || action.stdout || '').trim() || null,
    error: action.errorMessage || action.errorCode || action.status,
    operatorNextStep: 'Review the System Overlord ledger and this runtime policy/capability before using this surface in production.',
  };
}

export function skipFromSmokeAction(
  capability: SystemSupervisorSmokeCapability,
  action: SystemSupervisorActionRecord,
  summary: string,
  operatorNextStep: string,
): SystemSupervisorSmokeItem {
  return {
    capability,
    status: 'skipped',
    actionId: action.actionId,
    runtimeTarget: action.decision.runtimeTarget,
    summary,
    detail: String(action.stderr || action.stdout || '').trim() || null,
    error: action.errorMessage || null,
    operatorNextStep,
  };
}

export function shouldSkipOptionalSmokeRuntime(
  capability: SystemSupervisorSmokeCapability,
  action: SystemSupervisorActionRecord,
): boolean {
  const message = `${action.errorCode || ''} ${action.errorMessage || ''} ${action.stderr || ''}`.toLowerCase();
  if (capability === 'wsl.exec') {
    return action.errorCode === 'wsl_windows_required'
      || action.errorCode === 'spawn_failed'
      || /wsl/i.test(message)
      || /there is no distribution/i.test(message)
      || /windows subsystem for linux has no installed distributions/i.test(message);
  }
  if (capability === 'docker.exec') {
    return action.errorCode === 'spawn_failed'
      || /docker daemon/i.test(message)
      || /error during connect/i.test(message)
      || /is the docker daemon running/i.test(message)
      || /the system cannot find the file specified/i.test(message)
      || /cannot connect/i.test(message);
  }
  return false;
}

export function readSmokeStringArrayMetadata(
  action: SystemSupervisorActionRecord,
  field: string,
): string[] {
  const value = action.metadata?.[field];
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((entry) => String(entry || '').trim())
    .filter(Boolean);
}

export function parseSmokeJson(rawValue: string | null): Record<string, unknown> | null {
  const normalized = String(rawValue || '').trim();
  if (!normalized) {
    return null;
  }
  try {
    return JSON.parse(normalized) as Record<string, unknown>;
  } catch (error: unknown) {logger.warn('[smoke Actions] JSON parse failed', error); return null; }
}

