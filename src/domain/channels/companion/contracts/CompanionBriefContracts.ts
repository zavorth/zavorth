import { z } from 'zod';

/**
 * Companion bus-listener brief contracts (F2 revision v2).
 *
 * The Companion subscribes to the canonical AgentRunRuntimeEventBus and
 * accumulates events that match importance criteria throughout the day.
 * At brief time, the accumulated events are the facts. No per-source
 * adapters needed — every Zavorth system that emits events on the bus is
 * automatically visible to the Companion.
 */

/** Event types the Companion monitors. Configurable via the importance filter. */
export const BRIEF_MONITORED_EVENT_PATTERNS = [
  'agent.run.error',
  'agent.execution.failed',
  'agent.tool.error',
  'agent.companion.signal',
  'agent.companion.conversation',
  'agent.budget.stall_detected',
  'agent.budget.cancelled',
  'agent.session.compacted',
  'agent.subsession.reported',
  'agent.widget.error',
] as const;

export type BriefMonitoredEventPattern = (typeof BRIEF_MONITORED_EVENT_PATTERNS)[number];

export const BRIEF_FACT_SCHEMA = z.object({
  id: z.string().trim().min(1),
  sourceId: z.string().trim().min(1),
  eventType: z.string().trim().min(1),
  title: z.string().trim().min(1),
  detail: z.string().trim().optional(),
  importance: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
  timestamp: z.string().optional(),
});

export type BriefFact = z.infer<typeof BRIEF_FACT_SCHEMA>;

export const COMPANION_BRIEF_EVENT = 'agent.companion.brief';

export interface CompanionBriefResult {
  readonly briefId: string;
  readonly generatedAt: string;
  readonly factsCount: number;
  readonly redactedText: string;
  readonly facts: readonly BriefFact[];
  readonly deliveryTargets: readonly string[];
  readonly ok: boolean;
  readonly llmUsed: boolean;
  readonly warnings: readonly string[];
}

/** Structural port for channel delivery — satisfied by the runtime's channel send. */
export interface ICompanionBriefDeliveryPort {
  deliver(brief: CompanionBriefResult, channel: string): Promise<{ delivered: boolean; channel: string }>;
}

export interface CompanionBusListenerPort {
  onEvent(listener: (type: string, payload: Record<string, unknown>) => void): () => void;
}

export class BriefGenerationError extends Error {
  public readonly code = 'BRIEF_GENERATION_ERROR';
  public constructor(message: string, options?: { cause?: unknown }) {
    super(message, options ? { cause: options.cause } : undefined);
    this.name = 'BriefGenerationError';
  }
}
