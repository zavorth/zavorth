import { z } from 'zod';

/**
 * Companion vigilance contracts.
 *
 * The vigilance plane observes structured signals and decides, with an LLM,
 * whether something requires human attention. It is fail-closed by design:
 * every world-affecting outcome is born unapproved and only reaches execution
 * through the existing approval lease mechanism.
 */

export type VigilanceSignalKind = 'connector' | 'mcp' | 'bot' | 'session' | 'schedule' | 'custom';

export type VigilanceRiskClass = 'low' | 'moderate' | 'dangerous';

export const VIGILANCE_SIGNAL_SCHEMA = z.object({
  id: z.string().trim().min(1),
  sourceId: z.string().trim().min(1),
  kind: z.enum(['connector', 'mcp', 'bot', 'session', 'schedule', 'custom']),
  summary: z.string().trim().min(1),
  payload: z.record(z.string(), z.unknown()).optional(),
  riskClass: z.enum(['low', 'moderate', 'dangerous']).optional(),
  collectedAt: z.string().optional(),
});

export type VigilanceSignal = z.infer<typeof VIGILANCE_SIGNAL_SCHEMA>;

/** A single observation source. Adapters translate one external world each. */
export interface IVigilanceSource {
  readonly sourceId: string;
  collect(): Promise<VigilanceSignal[]>;
}

/** Minimal LLM port — the vigilance plane never knows which provider serves it. */
export interface CompanionLlmMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

/**
 * Token spend for one companion LLM call, surfaced so telemetry can record it.
 * Values are provider-reported when the runtime exposes them; the adapter
 * estimates only the sides the runtime leaves blank.
 */
export interface CompanionLlmUsage {
  readonly promptTokens: number;
  readonly completionTokens: number;
  /** Cached prompt tokens reported separately by the provider (Anthropic-style). */
  readonly cacheReadTokens?: number;
  /** Prompt tokens written to the provider cache, reported separately. */
  readonly cacheWriteTokens?: number;
}

export interface ICompanionLlmPort {
  chat(messages: readonly CompanionLlmMessage[]): Promise<{ content: string | null; usage?: CompanionLlmUsage }>;
}

export interface CompanionApprovalRequest {
  readonly prompt: string;
  readonly toolName: string | null;
  readonly args: Record<string, unknown>;
  readonly category: 'OS' | 'IOT' | 'WEB' | 'INTERNAL';
  readonly sessionId: string;
  readonly requestedBy: string;
  readonly reason: string;
}

export interface CompanionApprovalReceipt {
  readonly permissionId: string;
  readonly status: 'pending';
}

/** Approval gate port — backed by the existing pending-execution lease flow. */
export interface ICompanionApprovalPort {
  requestApproval(request: CompanionApprovalRequest): Promise<CompanionApprovalReceipt>;
}

/** Structural event bus port — satisfied by the canonical runtime event bus. */
export interface CompanionEventBusPort {
  emit(type: string, payload?: Record<string, unknown>): void | Promise<void>;
}

export const COMPANION_EVENT_CYCLE = 'agent.companion.signal';

export const COMPANION_DECISION_SCHEMA = z.object({
  insights: z
    .array(
      z.object({
        decision: z.enum(['ask', 'tell']),
        title: z.string().trim().min(1),
        reason: z.string().trim().min(1),
        suggestedTool: z.string().trim().min(1).optional(),
        suggestedArgs: z.record(z.string(), z.unknown()).optional(),
        sourceId: z.string().trim().min(1).optional(),
      }),
    )
    .max(50),
});

export type CompanionDecisionPayload = z.infer<typeof COMPANION_DECISION_SCHEMA>;

export interface CompanionVigilanceInsight {
  readonly decision: 'ask' | 'tell';
  readonly title: string;
  readonly reason: string;
  readonly suggestedTool: string | null;
  readonly suggestedArgs: Record<string, unknown> | null;
  readonly sourceId: string | null;
  readonly permissionId: string | null;
}

export type VigilanceSkipReason = 'no_sources' | 'no_signals' | 'throttled' | 'invalid_payload';

export interface CompanionVigilanceCycleResult {
  readonly cycleId: string;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly signalsCollected: number;
  readonly sourcesPolled: number;
  readonly insights: readonly CompanionVigilanceInsight[];
  readonly asked: number;
  readonly told: number;
  readonly ok: boolean;
  readonly skipped: VigilanceSkipReason | null;
  readonly warnings: readonly string[];
  readonly error?: { readonly code: string; readonly message: string };
}

export class VigilanceCycleError extends Error {
  public readonly code: string;

  public constructor(code: string, message: string, options?: { cause?: unknown }) {
    super(message, options ? { cause: options.cause } : undefined);
    this.name = 'VigilanceCycleError';
    this.code = code;
  }
}

export function buildVigilanceSystemPrompt(maxInsights: number): string {
  return [
    'You are the Zavorth Companion vigilance plane.',
    'You receive structured signals collected from the user environment.',
    'Judge whether anything requires human attention, and respond with ONE single JSON object only: no prose before or after it, no markdown fence.',
    'Exact shape: {"insights":[{"decision":"ask"|"tell","title":string,"reason":string,"suggestedTool"?:string,"suggestedArgs"?:object,"sourceId"?:string}]}.',
    '"decision" must be the lowercase string "ask" or "tell" — never "ASK", "Tell", or any other value.',
    'Use "ask" only when a human decision is genuinely required before an action.',
    'Use "tell" for informational insights that belong in the daily brief.',
    'Never invent facts that are not present in the signals. Never suggest destructive actions.',
    `Emit at most ${maxInsights} insights, ordered by importance. When nothing matters, respond with exactly {"insights":[]}.`,
  ].join('\n');
}
