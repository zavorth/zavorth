export type ActionExecutionStatus =
  | 'idle'
  | 'pending_approval'
  | 'executing'
  | 'success'
  | 'failed'
  | 'cancelled';

export interface ActionSecurityPolicy {
  readonly tier: 'read_only' | 'sandbox_mutation' | 'system_boundary' | 'destructive_danger';
  readonly requiresHumanConsent: boolean;
  readonly rationale?: string;
}

export interface MissionActionEnvelope {
  readonly actionId: string;
  readonly toolName: string;
  readonly intentDescription: string;
  readonly parameters: Record<string, unknown>;
  readonly status: ActionExecutionStatus;
  readonly startedAt: number;
  readonly completedAt?: number;
  readonly result?: Record<string, unknown> | string;
  readonly error?: string;
  readonly policy: ActionSecurityPolicy;
  readonly diffHunk?: string;
}

export function createActionEnvelope(
  toolName: string,
  parameters: Record<string, unknown>,
  options: {
    actionId?: string;
    intentDescription?: string;
    tier?: ActionSecurityPolicy['tier'];
    diffHunk?: string;
  } = {},
): MissionActionEnvelope {
  const tier = options.tier ?? 'read_only';
  return {
    actionId: options.actionId ?? `act_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`,
    toolName,
    intentDescription: options.intentDescription ?? `Invoking sovereign capability: ${toolName}`,
    parameters,
    status: tier === 'destructive_danger' || tier === 'system_boundary' ? 'pending_approval' : 'executing',
    startedAt: Date.now(),
    policy: {
      tier,
      requiresHumanConsent: tier === 'destructive_danger' || tier === 'system_boundary',
    },
    diffHunk: options.diffHunk,
  };
}
