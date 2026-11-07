import { z } from 'zod';

export const ActionSecurityPolicySchema = z.object({
  tier: z.enum(['read_only', 'sandbox_mutation', 'system_boundary', 'destructive_danger']),
  requiresHumanConsent: z.boolean(),
  rationale: z.string().optional(),
});

export const MissionActionEnvelopeSchema = z.object({
  actionId: z.string(),
  toolName: z.string(),
  intentDescription: z.string(),
  parameters: z.record(z.string(), z.unknown()),
  status: z.enum(['idle', 'pending_approval', 'executing', 'success', 'failed', 'cancelled']),
  startedAt: z.number(),
  completedAt: z.number().optional(),
  result: z.union([z.record(z.string(), z.unknown()), z.string()]).optional(),
  error: z.string().optional(),
  policy: ActionSecurityPolicySchema,
  diffHunk: z.string().optional(),
});

export const AgentRuntimeIncomingEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('turn_start'),
    missionId: z.string(),
    turnIndex: z.number(),
    modelId: z.string(),
  }),
  z.object({
    type: z.literal('thought_chunk'),
    missionId: z.string(),
    text: z.string(),
    durationMs: z.number().optional(),
  }),
  z.object({
    type: z.literal('content_chunk'),
    missionId: z.string(),
    text: z.string(),
  }),
  z.object({
    type: z.literal('action_requested'),
    missionId: z.string(),
    action: MissionActionEnvelopeSchema,
  }),
  z.object({
    type: z.literal('action_completed'),
    missionId: z.string(),
    actionId: z.string(),
    result: z.union([z.record(z.string(), z.unknown()), z.string()]),
  }),
  z.object({
    type: z.literal('turn_complete'),
    missionId: z.string(),
    promptTokens: z.number(),
    completionTokens: z.number(),
    cachedTokens: z.number().optional(),
    durationMs: z.number(),
  }),
  z.object({
    type: z.literal('stream_error'),
    missionId: z.string(),
    error: z.string(),
    code: z.string().optional(),
  }),
  z.object({
    type: z.literal('telemetry_heartbeat'),
    latencyMs: z.number(),
    activeMissions: z.number(),
    uptimeSeconds: z.number(),
  }),
]);

export type ValidatedIncomingEvent = z.infer<typeof AgentRuntimeIncomingEventSchema>;

export function parseIncomingHarnessEvent(rawJson: unknown): ValidatedIncomingEvent {
  return AgentRuntimeIncomingEventSchema.parse(rawJson);
}
