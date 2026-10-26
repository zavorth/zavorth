import { z } from 'zod';

/**
 * Companion mode contracts (U0).
 *
 * Thea is Zavorth in agent mode: one persisted state machine over the same
 * runtime, plus the declarative autonomy envelope it runs under. Fail-closed
 * by design: `observe` is auto by nature (read-only) and `irreversible`
 * always asks a human, so neither class is settable through the envelope.
 */

export const COMPANION_NAME = 'Thea' as const;

export const COMPANION_MODE_EVENT = 'agent.companion.mode';

export const COMPANION_MODE_STATE_SCHEMA = z.enum(['off', 'active', 'paused']);

export type CompanionModeState = z.infer<typeof COMPANION_MODE_STATE_SCHEMA>;

export const AUTONOMY_ACTION_CLASS_SCHEMA = z.enum([
  'observe',
  'local_write',
  'local_execute',
  'external_comm',
  'monetary',
  'irreversible',
]);

export type AutonomyActionClass = z.infer<typeof AUTONOMY_ACTION_CLASS_SCHEMA>;

export const AUTONOMY_DECISION_SCHEMA = z.enum(['auto', 'notify', 'ask']);

export type AutonomyDecision = z.infer<typeof AUTONOMY_DECISION_SCHEMA>;

/**
 * Only the four settable action classes are expressible: `observe` is auto by
 * nature and `irreversible` -> `ask` is a security invariant, never a setting.
 */
export const COMPANION_AUTONOMY_ENVELOPE_SCHEMA = z
  .object({
    local_write: AUTONOMY_DECISION_SCHEMA,
    local_execute: AUTONOMY_DECISION_SCHEMA,
    external_comm: AUTONOMY_DECISION_SCHEMA,
    monetary: AUTONOMY_DECISION_SCHEMA,
  })
  .strict();

export type CompanionAutonomyEnvelope = z.infer<typeof COMPANION_AUTONOMY_ENVELOPE_SCHEMA>;

export const DEFAULT_COMPANION_ENVELOPE: CompanionAutonomyEnvelope = {
  local_write: 'auto',
  local_execute: 'auto',
  external_comm: 'notify',
  monetary: 'ask',
};

export const COMPANION_MODE_FILE_SCHEMA = z
  .object({
    state: COMPANION_MODE_STATE_SCHEMA,
    updatedAt: z.string(),
    updatedBy: z.enum(['user', 'system']),
    reason: z.string().optional(),
  })
  .strict();

export class CompanionModeTransitionError extends Error {
  public readonly from: CompanionModeState;
  public readonly to: CompanionModeState;

  public constructor(from: CompanionModeState, to: CompanionModeState, message: string) {
    super(message);
    this.name = 'CompanionModeTransitionError';
    this.from = from;
    this.to = to;
  }
}

export interface CompanionModeSnapshot {
  readonly state: CompanionModeState;
  readonly updatedAt: string;
  readonly updatedBy: 'user' | 'system';
  readonly envelope: CompanionAutonomyEnvelope;
  readonly reason?: string;
}
