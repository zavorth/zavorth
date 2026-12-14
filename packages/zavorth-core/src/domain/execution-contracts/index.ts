/**
 * Pure cross-surface execution contracts shared across Backend, CLI, Desktop,
 * and Companion surfaces. Zero runtime dependencies.
 */

export const EXECUTION_MODES = [
  'read_only',
  'plan',
  'guarded',
  'workspace_auto',
  'full_access',
] as const;

export type ExecutionMode = (typeof EXECUTION_MODES)[number];

export const EXECUTION_SECURITY_TIERS = [
  'read_only',
  'workspace',
  'execute',
  'privileged',
] as const;

export type ExecutionSecurityTier = (typeof EXECUTION_SECURITY_TIERS)[number];

export const TURN_TRUST_LEVELS = [
  'local_workspace_data',
  'external_untrusted_data',
] as const;

export type TurnTrustLevel = (typeof TURN_TRUST_LEVELS)[number];

export interface TurnTrustContext {
  readonly trustLevel: TurnTrustLevel;
  readonly taintedBySources: readonly string[];
  readonly sessionId: string;
  readonly actorId: string | null;
}

export const APPROVAL_TRANSPORT_KINDS = [
  'interactive_push',
  'async_channel',
  'headless_none',
] as const;

export type ApprovalTransportKind = (typeof APPROVAL_TRANSPORT_KINDS)[number];

export const EXECUTION_TARGET_KINDS = [
  'local',
  'wsl2',
  'ssh',
  'container',
  'node_mesh',
] as const;

export type ExecutionTargetKind = (typeof EXECUTION_TARGET_KINDS)[number];

export interface ParticipantAddress {
  readonly channel: string;
  readonly participantId: string;
  readonly displayName?: string;
  readonly isExternal: boolean;
}

export type MemoryScopeId = string & { readonly __brand?: 'MemoryScopeId' };

export type PermissionModeUpdateStatus = 'applied' | 'pending_approval' | 'denied';

export interface PermissionModeUpdateResult {
  readonly status: PermissionModeUpdateStatus;
  readonly mode: ExecutionMode;
  readonly proposalId?: string;
  readonly reasonKey?: string;
}

const EXECUTION_MODE_ALIASES: Readonly<Record<string, ExecutionMode>> = {
  'read_only': 'read_only',
  'read-only': 'read_only',
  'readonly': 'read_only',
  'chat': 'read_only',
  'plan': 'plan',
  'plan_mode': 'plan',
  'plan-mode': 'plan',
  'plan mode': 'plan',
  'guarded': 'guarded',
  'ask': 'guarded',
  'assistant': 'guarded',
  'workspace_auto': 'workspace_auto',
  'workspace-auto': 'workspace_auto',
  'workspace auto': 'workspace_auto',
  'workspace': 'workspace_auto',
  'build': 'workspace_auto',
  'builder': 'workspace_auto',
  'auto-edit': 'workspace_auto',
  'auto_edit': 'workspace_auto',
  'full_access': 'full_access',
  'full-access': 'full_access',
  'full access': 'full_access',
  'full': 'full_access',
  'privileged': 'full_access',
  'operator': 'full_access',
};

/**
 * Normalizes any legacy or surface-specific posture label into the canonical
 * ExecutionMode enum. Returns null for unknown values (fail-closed).
 */
export function normalizeExecutionMode(raw: unknown): ExecutionMode | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const key = raw.trim().toLowerCase();
  return EXECUTION_MODE_ALIASES[key] ?? null;
}

export function mapExecutionModeToSecurityTier(mode: ExecutionMode): ExecutionSecurityTier {
  switch (mode) {
    case 'read_only':
    case 'plan':
      return 'read_only';
    case 'guarded':
      return 'workspace';
    case 'workspace_auto':
      return 'execute';
    case 'full_access':
      return 'privileged';
  }
}
