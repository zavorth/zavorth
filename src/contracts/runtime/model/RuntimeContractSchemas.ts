/**
 * Zod validation schemas for the canonical model runtime contracts.
 *
 * These schemas are the boundary validation for anything entering or leaving
 * the canonical runtime: persisted routes, receipt rehydration, external
 * plugin-provided route metadata. Valid inputs either parse into the
 * canonical types or fail with a precise error — invalid states are not
 * representable.
 */
import { z } from 'zod';
import type {
  ModelCapabilities,
  CapabilityEvidence,
} from './ModelCapabilities.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';
import type {
  RouteAttempt,
  RuntimeRouteReceipt,
} from './RuntimeRouteReceipt.js';
import { PROVIDER_IDS } from '../../../domain/providers/catalog/ProviderIdentifiers.js';

const nonEmptyString = z.string().min(1);

export const ToolCallingModeSchema = z.enum(['native', 'emulated', 'unknown']);
export const StreamingModeSchema = z.enum(['native', 'adapted', 'unsupported']);
export const StructuredOutputModeSchema = z.enum([
  'native',
  'repaired',
  'unsupported',
]);

export const ProviderProtocolSchema = z.enum([
  'openai_compatible',
  PROVIDER_IDS.anthropic,
  'anthropic_compatible',
  'claude_native',
  'gemini_native',
  'ollama_native',
  'local_openai_compatible',
  'gateway',
  'bespoke',
  'custom',
]);

export const ModelCapabilitiesSchema = z
  .object({
    chat: z.boolean(),
    tools: z.boolean(),
    structuredOutput: z.boolean(),
    streaming: z.boolean(),
    vision: z.boolean(),
    reasoning: z.boolean(),
    promptCaching: z.boolean(),
    maxInputTokens: z.number().int().positive().optional(),
    maxOutputTokens: z.number().int().positive().optional(),
  })
  .strict();

export const CapabilityEvidenceSchema = z
  .object({
    capability: nonEmptyString,
    value: z.union([z.boolean(), z.string(), z.number()]),
    source: z.enum(['catalog', 'adapter', 'probe', 'observed']),
    confidence: z.number().min(0).max(1),
    observedAt: z.string().min(1),
    expiresAt: z.string().min(1).optional(),
  })
  .strict();

export const ResolvedModelRouteSchema = z
  .object({
    providerId: nonEmptyString,
    modelId: nonEmptyString,
    protocol: ProviderProtocolSchema,
    baseUrl: z.string().transform((value) => value.trim().replace(/\/+$/, '')),
    credentialRef: z.string(),
    toolCalling: ToolCallingModeSchema,
    streaming: StreamingModeSchema,
    structuredOutput: StructuredOutputModeSchema,
    capabilities: ModelCapabilitiesSchema,
    contextWindow: z.number().int().positive().optional(),
    routeReceiptId: z.string(),
    contractVersion: z.literal('resolved-model-route/v1'),
  })
  .strict()
  .superRefine((route, ctx) => {
    // Bespoke plugin transports (e.g. process-spawned SDKs) are URL-less by
    // design; every other protocol must name a real http(s) endpoint.
    if (route.protocol === 'bespoke') {
      return;
    }
    if (!/^https?:\/\//i.test(route.baseUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['baseUrl'],
        message: 'baseUrl must be an http(s) URL for non-bespoke protocols',
      });
    }
  });

export const RouteAttemptStatusSchema = z.enum([
  'skipped_unavailable',
  'failed',
  'succeeded',
]);

export const RouteAttemptSchema = z
  .object({
    providerId: nonEmptyString,
    modelId: z.string().nullable(),
    protocol: ProviderProtocolSchema,
    status: RouteAttemptStatusSchema,
    fallback: z.boolean(),
    durationMs: z.number().int().nonnegative(),
    error: z.string().optional(),
  })
  .strict();

export const RuntimeRouteReceiptSchema = z
  .object({
    id: nonEmptyString,
    contractVersion: z.literal('runtime-route-receipt/v1'),
    source: z.literal('CanonicalModelRuntime'),
    requestedProviderId: z.string(),
    primaryProviderId: z.string(),
    resolvedProviderId: z.string(),
    resolvedModelId: z.string().nullable(),
    fallbackAllowed: z.boolean(),
    fallbackUsed: z.boolean(),
    providerChain: z.array(z.string()),
    attempts: z.array(RouteAttemptSchema),
    route: ResolvedModelRouteSchema,
    request: z.object({
      messageCount: z.number().int().nonnegative(),
      toolCount: z.number().int().nonnegative(),
      inputChars: z.number().int().nonnegative(),
    }),
    generatedAt: z.string().min(1),
  })
  .strict();

/** Parse an unknown value into a `ResolvedModelRoute`, throwing on invalid input. */
export function parseResolvedModelRoute(value: unknown): ResolvedModelRoute {
  return ResolvedModelRouteSchema.parse(value) as ResolvedModelRoute;
}

/** Safely parse into a `ResolvedModelRoute`, returning null on invalid input. */
export function tryParseResolvedModelRoute(value: unknown): ResolvedModelRoute | null {
  const result = ResolvedModelRouteSchema.safeParse(value);
  return result.success ? (result.data as ResolvedModelRoute) : null;
}

/** Parse an unknown value into a `RuntimeRouteReceipt`, throwing on invalid input. */
export function parseRuntimeRouteReceipt(value: unknown): RuntimeRouteReceipt {
  return RuntimeRouteReceiptSchema.parse(value) as RuntimeRouteReceipt;
}

/** Safely parse into a `RuntimeRouteReceipt`, returning null on invalid input. */
export function tryParseRuntimeRouteReceipt(value: unknown): RuntimeRouteReceipt | null {
  const result = RuntimeRouteReceiptSchema.safeParse(value);
  return result.success ? (result.data as RuntimeRouteReceipt) : null;
}

/** Parse an unknown value into `ModelCapabilities`, throwing on invalid input. */
export function parseModelCapabilities(value: unknown): ModelCapabilities {
  return ModelCapabilitiesSchema.parse(value) as ModelCapabilities;
}

/** Parse an unknown value into `CapabilityEvidence`, throwing on invalid input. */
export function parseCapabilityEvidence(value: unknown): CapabilityEvidence {
  return CapabilityEvidenceSchema.parse(value) as CapabilityEvidence;
}

/** Parse an unknown value into a `RouteAttempt`, throwing on invalid input. */
export function parseRouteAttempt(value: unknown): RouteAttempt {
  return RouteAttemptSchema.parse(value) as RouteAttempt;
}

export type ParsedRouteAttemptStatus = z.infer<typeof RouteAttemptStatusSchema>;
export type ParsedCapabilityEvidenceSource = z.infer<typeof CapabilityEvidenceSchema>['source'];
