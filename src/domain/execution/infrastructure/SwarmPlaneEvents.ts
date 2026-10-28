import { z } from 'zod';

/**
 * Swarm Scale Plane lifecycle event contract ("the plane grows events").
 *
 * The plane owns every mission transition (launch, worker claim, worker
 * terminal, budget enforcement, cancellation). This contract is the typed,
 * Zod-validated shape it PUSHES to the outside at every transition. The plane
 * itself knows nothing about a transport — composition wires the eventSink
 * callback (canonical runtime bus, swarm board projector). The persisted
 * snapshot remains the source of truth; events are the notification, never
 * the state.
 */

/** Discriminator kinds of the lifecycle event union. */
export const SWARM_PLANE_EVENT_KINDS = [
  'run_launched',
  'agent_status_changed',
  'run_status_changed',
  'budget_exceeded',
  'run_cancelled',
] as const;
export type SwarmPlaneEventKind = (typeof SWARM_PLANE_EVENT_KINDS)[number];

/** Agent statuses that appear in agent_status_changed transitions. */
const agentStatusSchema = z.enum(['queued', 'running', 'completed', 'failed', 'cancelled']);
export type SwarmPlaneEventAgentStatus = z.infer<typeof agentStatusSchema>;

/** Run statuses that appear in run_status_changed transitions. */
const runStatusSchema = z.enum(['planned', 'running', 'paused', 'completed', 'failed', 'cancelled']);
export type SwarmPlaneEventRunStatus = z.infer<typeof runStatusSchema>;

/** ISO-8601 timestamp; the plane stamps every event with Date.toISOString(). */
const isoTimestampSchema = z.iso.datetime();

/** Fields shared by every lifecycle event. */
const baseEventFields = {
  runId: z.string().min(1),
  /** Optional human-readable context (objective, pause reason, failure text). */
  reason: z.string().optional(),
  timestamp: isoTimestampSchema,
};

/** Zod boundary for lifecycle events: strict objects, zero unknown keys. */
export const swarmPlaneEventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('run_launched'),
    ...baseEventFields,
  }).strict(),
  z.object({
    kind: z.literal('agent_status_changed'),
    agentId: z.string().min(1),
    from: agentStatusSchema,
    to: agentStatusSchema,
    ...baseEventFields,
  }).strict(),
  z.object({
    kind: z.literal('run_status_changed'),
    from: runStatusSchema,
    to: runStatusSchema,
    ...baseEventFields,
  }).strict(),
  z.object({
    kind: z.literal('budget_exceeded'),
    /** Present when a single agent violated a per-agent budget; absent for mission-level budgets. */
    agentId: z.string().min(1).optional(),
    ...baseEventFields,
  }).strict(),
  z.object({
    kind: z.literal('run_cancelled'),
    ...baseEventFields,
  }).strict(),
]);

/** The typed lifecycle event the plane emits, inferred from the Zod contract. */
export type SwarmPlaneEvent = z.infer<typeof swarmPlaneEventSchema>;

/** Structural port the plane accepts: push one lifecycle event. Absent sink = no-op. */
export type SwarmPlaneEventSink = (event: SwarmPlaneEvent) => void;

/**
 * Canonical runtime bus topics for the lifecycle events. Dot style matches the
 * existing event names on the bus (agent.run.created, agent.budget.cancelled…).
 */
export type SwarmPlaneEventTopic =
  | 'swarm.run.launched'
  | 'swarm.agent.status_changed'
  | 'swarm.run.status_changed'
  | 'swarm.budget.exceeded'
  | 'swarm.run.cancelled';

const TOPIC_FOR_EVENT_KIND: Record<SwarmPlaneEventKind, SwarmPlaneEventTopic> = {
  run_launched: 'swarm.run.launched',
  agent_status_changed: 'swarm.agent.status_changed',
  run_status_changed: 'swarm.run.status_changed',
  budget_exceeded: 'swarm.budget.exceeded',
  run_cancelled: 'swarm.run.cancelled',
};

/** Maps a lifecycle event onto its canonical bus topic. */
export function swarmPlaneEventTopic(event: SwarmPlaneEvent): SwarmPlaneEventTopic {
  return TOPIC_FOR_EVENT_KIND[event.kind];
}

/** Validates an untrusted payload against the contract; null when it is not a lifecycle event. */
export function parseSwarmPlaneEvent(input: unknown): SwarmPlaneEvent | null {
  const result = swarmPlaneEventSchema.safeParse(input);
  return result.success ? result.data : null;
}
