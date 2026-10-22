/**
 * Provider plugin protocol — the wire contract between Zavorth and a provider
 * plugin that runs as a command instead of a live object.
 *
 * The plugin is a process that speaks newline-delimited JSON on stdio: one
 * JSON object per line, in both directions. The parent sends request frames,
 * the plugin answers with response frames correlated by the frame id.
 *
 * Two rules shape the protocol:
 *
 *  1. The protocol never carries a secret. The credential reaches the plugin
 *     through the process environment, under the env var names the plugin
 *     manifest declares.
 *  2. The abort signal never crosses the wire either: cancellation is the
 *     parent's decision and is enforced by closing the session.
 *
 * Both directions are validated at the boundary: a frame that does not hold
 * the contract is refused instead of being interpreted loosely.
 */

import { z } from 'zod';
import type {
  ChatMessage,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/providers/domain/ports/ILanguageModelProvider.js';

export const PROVIDER_PLUGIN_PROTOCOL_VERSION = 'zavorth-provider-plugin/1' as const;

/** The chat options that cross the wire. The abort signal stays in the parent. */
export type ProviderPluginWireOptions = Omit<ProviderChatOptions, 'signal'>;

const inlineDataSchema: z.ZodType<ChatMessage['inlineData']> = z.array(
  z.object({
    mimeType: z.string(),
    data: z.string(),
    fileName: z.string().optional(),
  }),
);

const toolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()),
});

const chatMessageSchema: z.ZodType<ChatMessage> = z.object({
  role: z.enum(['user', 'assistant', 'system', 'tool']),
  content: z.string().nullable(),
  inlineData: inlineDataSchema.optional(),
  toolCallId: z.string().optional(),
  toolName: z.string().optional(),
  toolCalls: z.array(toolCallSchema).optional(),
  cacheBreakpoint: z.boolean().optional(),
});

const toolParameterSchema: z.ZodType<ToolDefinition['parameters']['properties'][string]> = z.lazy(() =>
  z.object({
    type: z.string(),
    description: z.string(),
    enum: z.array(z.string()).optional(),
    items: z.object({ type: z.string(), description: z.string().optional() }).optional(),
    properties: z.record(z.string(), toolParameterSchema).optional(),
    required: z.array(z.string()).optional(),
  }),
);

const toolDefinitionSchema: z.ZodType<ToolDefinition> = z.object({
  name: z.string(),
  description: z.string(),
  category: z.string().optional(),
  dangerLevel: z.string().optional(),
  requiresPermission: z.boolean().optional(),
  metadata: z
    .object({
      pluginId: z.string().optional(),
      source: z.string().optional(),
      sourceTrusted: z.boolean().optional(),
    })
    .catchall(z.unknown())
    .optional(),
  parameters: z.object({
    type: z.literal('object'),
    properties: z.record(z.string(), toolParameterSchema),
    required: z.array(z.string()).optional(),
  }),
});

const providerNativeToolSchema = z.object({
  name: z.enum([
    'google_search',
    'provider_web_search',
    'provider_code_execution',
    'code_execution',
    'provider_vision',
    'provider_audio',
    'provider_media_generation',
  ]),
  reason: z.string(),
  requiredEvidence: z.enum(['citations', 'grounding_metadata', 'none']).optional(),
});

const wireOptionsSchema: z.ZodType<ProviderPluginWireOptions> = z.object({
  modelName: z.string().optional(),
  providerNativeTools: z.array(providerNativeToolSchema).optional(),
  reasoningEffort: z.enum(['none', 'low', 'medium', 'high', 'xhigh']).optional(),
  maxTokens: z.number().optional(),
  temperature: z.number().optional(),
  enablePromptCache: z.boolean().optional(),
  constrainedDecoding: z
    .object({
      enabled: z.boolean(),
      jsonSchema: z.record(z.string(), z.unknown()).optional(),
      schemaName: z.string().optional(),
      forcedToolName: z.string().optional(),
    })
    .optional(),
  sessionId: z.string().optional(),
  multimodalFallbackRequired: z.boolean().optional(),
  timeoutMs: z.number().optional(),
});

/** The context the plugin factory receives when the session starts. */
export const providerPluginInitPayloadSchema = z.object({
  providerName: z.string().min(1),
  baseUrl: z.string().nullable(),
  credentialEnv: z.string().nullable(),
  defaultModel: z.string().min(1),
});

export type ProviderPluginInitPayload = z.infer<typeof providerPluginInitPayloadSchema>;

/** The payload of a provider call. */
export const providerPluginCallPayloadSchema = z.object({
  messages: z.array(chatMessageSchema),
  tools: z.array(toolDefinitionSchema).optional(),
  options: wireOptionsSchema.optional(),
});

export type ProviderPluginCallPayload = z.infer<typeof providerPluginCallPayloadSchema>;

/** What the plugin tells the parent about itself. */
export const providerPluginDescriptorSchema = z.object({
  name: z.string().min(1),
  supportsStreaming: z.boolean(),
});

export type ProviderPluginDescriptor = z.infer<typeof providerPluginDescriptorSchema>;

export const providerPluginRequestFrameSchema = z.discriminatedUnion('type', [
  z.object({
    v: z.literal(1),
    type: z.literal('init'),
    id: z.string().min(1),
    payload: providerPluginInitPayloadSchema,
  }),
  z.object({
    v: z.literal(1),
    type: z.literal('chat'),
    id: z.string().min(1),
    payload: providerPluginCallPayloadSchema,
  }),
  z.object({
    v: z.literal(1),
    type: z.literal('streamChat'),
    id: z.string().min(1),
    payload: providerPluginCallPayloadSchema,
  }),
  z.object({
    v: z.literal(1),
    type: z.literal('describe'),
    id: z.string().min(1),
    payload: z.object({}).strict(),
  }),
]);

export type ProviderPluginRequestFrame = z.infer<typeof providerPluginRequestFrameSchema>;

const streamEventSchema = z.object({
  type: z.enum(['start', 'delta', 'tool_call_delta', 'done']),
  delta: z.string().optional(),
  accumulated: z.string().optional(),
  chunkIndex: z.number().optional(),
  toolCallDelta: z
    .object({
      index: z.number(),
      id: z.string().optional(),
      name: z.string().optional(),
      argumentsDelta: z.string().optional(),
      arguments: z.string().optional(),
    })
    .optional(),
  response: z
    .object({
      content: z.string().nullable(),
      toolCalls: z.array(toolCallSchema),
      finishReason: z.string(),
      metadata: z.record(z.string(), z.unknown()).optional(),
      tokens: z
        .object({
          input: z.number(),
          output: z.number(),
          cacheRead: z.number().optional(),
          cacheWrite: z.number().optional(),
        })
        .optional(),
    })
    .optional(),
  done: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const providerPluginResponseFrameSchema = z.discriminatedUnion('type', [
  z.object({
    v: z.literal(1),
    type: z.literal('ready'),
    id: z.string().min(1),
    payload: providerPluginDescriptorSchema,
  }),
  z.object({
    v: z.literal(1),
    type: z.literal('chat.result'),
    id: z.string().min(1),
    payload: z.object({
      content: z.string().nullable(),
      toolCalls: z.array(toolCallSchema),
      finishReason: z.string(),
      metadata: z.record(z.string(), z.unknown()).optional(),
      tokens: z
        .object({
          input: z.number(),
          output: z.number(),
          cacheRead: z.number().optional(),
          cacheWrite: z.number().optional(),
        })
        .optional(),
    }),
  }),
  z.object({
    v: z.literal(1),
    type: z.literal('stream.event'),
    id: z.string().min(1),
    payload: streamEventSchema,
  }),
  z.object({
    v: z.literal(1),
    type: z.literal('stream.batch'),
    id: z.string().min(1),
    payload: z.array(streamEventSchema),
  }),
  z.object({
    v: z.literal(1),
    type: z.literal('error'),
    id: z.string().min(1),
    payload: z.object({
      code: z.string().min(1),
      message: z.string().min(1),
    }),
  }),
]);

export type ProviderPluginResponseFrame = z.infer<typeof providerPluginResponseFrameSchema>;

/** The response payload the parent reads back as a provider response. */
export type ProviderPluginChatResult = Extract<
  ProviderPluginResponseFrame,
  { type: 'chat.result' }
>['payload'];

/** Encodes a frame as one protocol line. */
export function encodeProviderPluginFrame(frame: ProviderPluginRequestFrame | ProviderPluginResponseFrame): string {
  return `${JSON.stringify(frame)}\n`;
}

/**
 * Splits a stdout buffer into protocol lines. A partial trailing line is
 * kept until the rest arrives, so a frame split across two chunks is still
 * read as one frame.
 */
export function splitProviderPluginLines(buffer: string): { lines: string[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const parts = normalized.split('\n');
  const rest = parts.pop() ?? '';
  return { lines: parts, rest };
}
