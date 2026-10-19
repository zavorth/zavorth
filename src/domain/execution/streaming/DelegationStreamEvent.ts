import { z } from 'zod';

/**
 * DelegationStreamEvent (Phase P7.d) — the canonical execution streaming
 * contract. One normalized event family carries delegated execution
 * activity to EVERY surface and channel (CLI, chat, SSE, messaging) through
 * the existing AgentRunRuntimeEventBus — surfaces render, the core never
 * duplicates per-surface streaming logic.
 *
 * Physical metrics (outputBytes, cpuTimeMs, silentMs) come from the
 * PhysicalActivityProbe evidence and the isolation receipt — the black-box
 * truth, never a guess.
 */
export const delegationStreamEventTypeSchema = z.enum([
  'delegation.started',
  'delegation.tick',
  'delegation.heartbeat',
  'delegation.completed',
  'delegation.failed',
]);

export type DelegationStreamEventType = z.infer<typeof delegationStreamEventTypeSchema>;

const isoTimestamp = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'must be an ISO timestamp');

const delegationStreamEventBaseSchema = z
  .object({
    executionId: z.string().min(1),
    agentId: z.string().min(1),
    capabilityId: z.string().min(1),
    at: isoTimestamp,
    transportKind: z.string().min(1).nullable().optional(),
    isolationKind: z.string().min(1).nullable().optional(),
    /** The chat/session surface that owns the delegation (when attributed). */
    sessionId: z.string().min(1).nullable().optional(),
    /** Messaging channel attribution (when the delegation is channel-originated). */
    channel: z.string().min(1).nullable().optional(),
    surfaceChatId: z.string().min(1).nullable().optional(),
  })
  .strict();

export const delegationStartedEventSchema = delegationStreamEventBaseSchema;

export const delegationTickEventSchema = delegationStreamEventBaseSchema.extend({
  outputBytes: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  chunkBytes: z.number().int().positive(),
  cpuTimeMs: z.number().int().nonnegative().nullable().optional(),
  lastOutputAt: isoTimestamp,
  /** Last meaningful log line, tail-trimmed by the coordinator. */
  tail: z.string().max(240),
});

export const delegationHeartbeatEventSchema = delegationStreamEventBaseSchema.extend({
  outputBytes: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  /** How long the stream has been physically silent. */
  silentMs: z.number().int().nonnegative(),
});

export const delegationCompletedEventSchema = delegationStreamEventBaseSchema.extend({
  outputBytes: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  exitCode: z.number().int().nullable().optional(),
});

export const delegationFailedEventSchema = delegationStreamEventBaseSchema.extend({
  outputBytes: z.number().int().nonnegative().nullable().optional(),
  durationMs: z.number().int().nonnegative().nullable().optional(),
  reason: z.string().min(1),
});

export const delegationStreamEventSchema = z.discriminatedUnion('kind', [
  delegationStartedEventSchema.extend({ kind: z.literal('delegation.started') }),
  delegationTickEventSchema.extend({ kind: z.literal('delegation.tick') }),
  delegationHeartbeatEventSchema.extend({ kind: z.literal('delegation.heartbeat') }),
  delegationCompletedEventSchema.extend({ kind: z.literal('delegation.completed') }),
  delegationFailedEventSchema.extend({ kind: z.literal('delegation.failed') }),
]);

export type DelegationStartedEvent = z.infer<typeof delegationStartedEventSchema> & {
  readonly kind: 'delegation.started';
};
export type DelegationTickEvent = z.infer<typeof delegationTickEventSchema> & {
  readonly kind: 'delegation.tick';
};
export type DelegationHeartbeatEvent = z.infer<typeof delegationHeartbeatEventSchema> & {
  readonly kind: 'delegation.heartbeat';
};
export type DelegationCompletedEvent = z.infer<typeof delegationCompletedEventSchema> & {
  readonly kind: 'delegation.completed';
};
export type DelegationFailedEvent = z.infer<typeof delegationFailedEventSchema> & {
  readonly kind: 'delegation.failed';
};
export type DelegationStreamEvent = z.infer<typeof delegationStreamEventSchema>;

/** Parse fail-closed: a malformed streaming event never reaches a surface. */
export function parseDelegationStreamEvent(raw: unknown): DelegationStreamEvent {
  if (raw && typeof raw === 'object' && Object.prototype.hasOwnProperty.call(raw, '__proto__')) {
    throw new Error('delegation stream event carries a forbidden __proto__ key; fail-closed');
  }
  return delegationStreamEventSchema.parse(raw);
}
