import { z } from 'zod';
import type { SttTransportType } from './SpeechTranscriptionContract.js';
import { connectorCredentials, secrets } from '@zavorth/config/credentials.js';

/**
 * Environment variable naming convention used by the STT config layer.
 * Packs reference env vars by name so secrets never live in provider.json.
 */
export const sttApiKeyEnvSchema = z.string().min(1);

/**
 * Shared fields for every transport variant.
 */
const sttProviderBaseSchema = z.object({
  providerId: z.string().min(1),
  label: z.string().min(1).optional(),
  apiKeyEnvVar: sttApiKeyEnvSchema.optional(),
  apiKeyEnvVarAliases: z.array(sttApiKeyEnvSchema).optional(),
  modelId: z.string().min(1).optional(),
  meeting: z.object({
    pcm16WavInput: z.boolean(),
    aliases: z.array(z.string().trim().min(1)).optional(),
  }).optional(),
  /**
   * Time unit used by the provider's start/end fields. `startMs`/`endMs` and
   * Azure `Offset`/`Duration` are always normalized to ms regardless of this.
   */
  timeUnit: z.enum(['seconds', 'milliseconds', 'ticks']).default('seconds'),
});

/**
 * HTTP transport: raw HTTP/REST transcription APIs (OpenAI, Deepgram, Azure, Gemini, ...).
 * Request style selects how the audio payload is sent.
 */
const httpSttProviderSchema = sttProviderBaseSchema.extend({
  transport: z.literal('http'),
  transcribeUrl: z.string().min(1),
  requestStyle: z
    .enum(['raw-audio', 'json-base64', 'multipart', 'template'])
    .default('raw-audio'),
  authHeaderName: z.string().min(1).default('Authorization'),
  authScheme: z.string().min(1).nullable().default('Bearer'),
  authQueryParam: z.string().min(1).optional(),
  requestHeaderNames: z
    .object({
      contentType: z.string().min(1).optional(),
      language: z.string().min(1).optional(),
    })
    .optional(),
  transcriptPath: z.string().min(1).default('text'),
  languagePath: z.string().min(1).optional(),
  /** Path to the provider's word-level timestamp array (e.g. Deepgram alternatives.words). */
  wordsPath: z.string().min(1).optional(),
  queryParamNames: z
    .object({
      prompt: z.string().min(1).optional(),
      temperature: z.string().min(1).optional(),
      wordTimestamps: z.string().min(1).optional(),
    })
    .optional(),
  payloadTemplate: z.string().optional(),
  timeoutMs: z.number().int().positive().default(120_000),
});

/**
 * WebSocket transport: streaming transcription over a live socket.
 */
const websocketSttProviderSchema = sttProviderBaseSchema.extend({
  transport: z.literal('websocket'),
  wsUrl: z.string().min(1),
  protocol: z.string().min(1).optional(),
  transcriptPath: z.string().min(1).default('text'),
  timeoutMs: z.number().int().positive().default(120_000),
});

/**
 * SDK transport: a dedicated client library loaded at runtime.
 */
const sdkSttProviderSchema = sttProviderBaseSchema.extend({
  transport: z.literal('sdk'),
  sdkModule: z.string().min(1),
  factoryFunction: z.string().min(1),
  configField: z.string().min(1).optional(),
  transcriptPath: z.string().min(1).optional(),
});

/**
 * CLI transport: a local command-line transcriber (whisper.cpp, faster-whisper, ...).
 */
const cliSttProviderSchema = sttProviderBaseSchema.extend({
  transport: z.literal('cli'),
  command: z.string().min(1),
  args: z.array(z.string()).optional(),
  transcriptPath: z.string().min(1).default('text'),
  timeoutMs: z.number().int().positive().default(120_000),
  /** Path to segment timestamps in the CLI's JSON output (e.g. whisper.cpp `transcription`). */
  segmentsPath: z.string().min(1).default('segments'),
  /** Args used instead of `args` when word timestamps are requested. */
  wordTimestampArgs: z.array(z.string()).optional(),
  /** Path to the provider's word-level timestamp array in JSON output. */
  wordsPath: z.string().min(1).optional(),
});

/**
 * In-process transport: a transcriber imported from a local module.
 */
const inProcessSttProviderSchema = sttProviderBaseSchema.extend({
  transport: z.literal('in-process'),
  engineModule: z.string().min(1),
  engineFunction: z.string().min(1),
  modelId: z.string().optional(),
});

/**
 * MCP transport: an MCP server exposing a transcription tool.
 */
const mcpSttProviderSchema = sttProviderBaseSchema.extend({
  transport: z.literal('mcp'),
  mcpServerId: z.string().min(1),
  toolName: z.string().min(1),
  serverArgs: z.array(z.string()).optional(),
});

/**
 * Discriminated union: the `transport` field selects the config variant,
 * guaranteeing every provider config is fully validated at load time.
 */
export const sttProviderConfigSchema = z.discriminatedUnion('transport', [
  httpSttProviderSchema,
  websocketSttProviderSchema,
  sdkSttProviderSchema,
  cliSttProviderSchema,
  inProcessSttProviderSchema,
  mcpSttProviderSchema,
]);

export type SttProviderConfig = z.infer<typeof sttProviderConfigSchema>;
export type HttpSttProviderConfig = z.infer<typeof httpSttProviderSchema>;
export type WebsocketSttProviderConfig = z.infer<typeof websocketSttProviderSchema>;
export type SdkSttProviderConfig = z.infer<typeof sdkSttProviderSchema>;
export type CliSttProviderConfig = z.infer<typeof cliSttProviderSchema>;
export type InProcessSttProviderConfig = z.infer<typeof inProcessSttProviderSchema>;
export type McpSttProviderConfig = z.infer<typeof mcpSttProviderSchema>;

/**
 * Resolves the API key for a provider config from the config layer.
 * Returns null when the key is required but missing.
 */
export function resolveSttApiKey(config: SttProviderConfig): string | null {
  const envVars = [config.apiKeyEnvVar, ...(config.apiKeyEnvVarAliases || [])];
  for (const envVar of envVars) {
    if (!envVar) continue;
    const value = connectorCredentials.get(envVar) ?? secrets.get(envVar);
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

export const STT_TRANSPORT_TYPES: readonly SttTransportType[] = [
  'http',
  'websocket',
  'sdk',
  'cli',
  'in-process',
  'mcp',
] as const;
