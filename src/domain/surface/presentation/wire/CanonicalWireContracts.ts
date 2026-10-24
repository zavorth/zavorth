import { z } from 'zod';

export const WireErrorDetailSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
  code: z.string().optional(),
});

export const WireErrorEnvelopeSchema = z.object({
  ok: z.literal(false),
  error: z.string(),
  code: z.string(),
  details: z.array(WireErrorDetailSchema).optional(),
});

export type WireErrorEnvelope = z.infer<typeof WireErrorEnvelopeSchema>;

export function createWireSuccessEnvelopeSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    ok: z.literal(true),
    data: dataSchema,
  });
}

// ---------------------------------------------------------------------------
// 1. Sparks IPC Schemas (Autonomous Agents / Personas)
// ---------------------------------------------------------------------------
export const SparkSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: z.string(),
  avatar: z.string().optional(),
  swarmEnabled: z.boolean(),
  isolationMode: z.enum(['direct', 'docker', 'sandbox', 'microvm']),
  allowedTools: z.array(z.string()).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type SparkSummary = z.infer<typeof SparkSummarySchema>;

export const SparkListRequestSchema = z.object({
  filter: z.string().optional(),
});

export const SparkListResponseSchema = z.object({
  sparks: z.array(SparkSummarySchema),
});

export const SparkCreateRequestSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1, 'Spark name is required'),
  role: z.string().default('Autonomous Specialist'),
  avatar: z.string().optional(),
  systemPrompt: z.string().optional(),
  swarmEnabled: z.boolean().default(true),
  isolationMode: z.enum(['direct', 'docker', 'sandbox', 'microvm']).default('direct'),
  allowedTools: z.array(z.string()).optional(),
});

export const SparkCreateResponseSchema = z.object({
  spark: SparkSummarySchema,
});

export const SparkToggleRequestSchema = z.object({
  id: z.string().min(1, 'Spark id is required'),
});

export const SparkToggleResponseSchema = z.object({
  spark: SparkSummarySchema,
});

export const SparkDeleteRequestSchema = z.object({
  id: z.string().min(1, 'Spark id is required'),
});

export const SparkDeleteResponseSchema = z.object({
  deleted: z.boolean(),
  id: z.string(),
});

export const SparkRunRequestSchema = z.object({
  id: z.string().min(1, 'Spark id is required'),
  prompt: z.string().min(1, 'Prompt is required'),
});

export const SparkRunResponseSchema = z.object({
  sparkId: z.string(),
  output: z.string(),
  timestamp: z.string(),
});

// ---------------------------------------------------------------------------
// 2. Capability Bento Hub Schemas
// ---------------------------------------------------------------------------
export const CapabilitySummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  tier: z.enum(['core', 'standard', 'elevated', 'dangerous']),
  enabled: z.boolean(),
  category: z.string(),
});

export type CapabilitySummary = z.infer<typeof CapabilitySummarySchema>;

export const CapabilityListRequestSchema = z.object({
  search: z.string().optional(),
  tier: z.string().optional(),
});

export const CapabilityListResponseSchema = z.object({
  capabilities: z.array(CapabilitySummarySchema),
});

export const CapabilityExecuteRequestSchema = z.object({
  capabilityId: z.string().min(1, 'Capability identifier is required'),
  params: z.record(z.string(), z.unknown()).default({}),
});

export const CapabilityExecuteResponseSchema = z.object({
  capabilityId: z.string(),
  result: z.unknown(),
  durationMs: z.number().nonnegative(),
});

// ---------------------------------------------------------------------------
// 3. Tokenomics & Reasoning Telemetry Schemas
// ---------------------------------------------------------------------------
export const TokenomicsGetRequestSchema = z.object({
  windowMinutes: z.number().int().positive().default(60),
});

export const TokenomicsGetResponseSchema = z.object({
  usedTokens: z.number().nonnegative(),
  tokenLimit: z.number().positive(),
  costEstimateUsd: z.number().nonnegative(),
  windowMinutes: z.number().positive(),
});

export const TokenomicsUpdateRequestSchema = z.object({
  tokenLimit: z.number().int().positive('Token limit must be positive'),
  hardCap: z.boolean().default(false),
});

export const TokenomicsUpdateResponseSchema = z.object({
  updated: z.boolean(),
  tokenLimit: z.number().positive(),
  hardCap: z.boolean(),
});

// ---------------------------------------------------------------------------
// 4. Provider Radar & Model Latency Schemas
// ---------------------------------------------------------------------------
export const ProviderLatencyStatusSchema = z.enum(['optimal', 'moderate', 'slow', 'offline']);
export type ProviderLatencyStatus = z.infer<typeof ProviderLatencyStatusSchema>;

export const RadarPingAllRequestSchema = z.object({});

export const RadarPingAllResponseSchema = z.object({
  latencies: z.record(z.string(), z.number()),
  timestamp: z.string(),
});

export const RadarPingProviderRequestSchema = z.object({
  providerId: z.string().min(1, 'Provider identifier is required'),
});

export const RadarPingProviderResponseSchema = z.object({
  providerId: z.string(),
  latencyMs: z.number().nonnegative(),
  status: ProviderLatencyStatusSchema,
});

// ---------------------------------------------------------------------------
// 5. Modular i18n Locales Schemas
// ---------------------------------------------------------------------------
export const LocaleDomainSchema = z.enum([
  'chat',
  'workbench',
  'governance',
  'sparks',
  'capabilities',
  'settings',
]);
export type LocaleDomain = z.infer<typeof LocaleDomainSchema>;

export const LocalizationLoadSliceRequestSchema = z.object({
  locale: z.string().min(1, 'Locale tag is required'),
  domain: LocaleDomainSchema,
});

export const LocalizationLoadSliceResponseSchema = z.object({
  locale: z.string(),
  canonicalTag: z.string(),
  domain: LocaleDomainSchema,
  entries: z.record(z.string(), z.string()),
  count: z.number().nonnegative(),
});

export const LocalizationTranslateRequestSchema = z.object({
  locale: z.string().min(1, 'Locale tag is required'),
  entries: z.record(z.string(), z.string()),
});

export const LocalizationTranslateResponseSchema = z.object({
  locale: z.string(),
  translations: z.record(z.string(), z.string()),
  count: z.number().nonnegative(),
});
