import { z, type ZodType } from 'zod';
import type { ToolCategory } from '../tool-runtime/types/IZavorthTool.js';

const optionalText = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() || undefined : value),
  z.string().min(1).optional(),
);

const requiredPromptText = z.string().trim().min(1);

const toolCategorySchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toUpperCase() : value),
  z.enum(['OS', 'IOT', 'WEB', 'INTERNAL']).optional(),
);

const requestedToolsSchema = z.array(z.string().trim().min(1)).optional().default([]);
const metadataSchema = z.record(z.string(), z.unknown()).optional();

export const ToolRuntimeExecuteRequestSchema = z.object({
  prompt: requiredPromptText,
  category: toolCategorySchema,
  sessionId: optionalText,
  requestedBy: optionalText,
  surface: optionalText,
}).passthrough();

export const NexusExecuteRequestSchema = ToolRuntimeExecuteRequestSchema.extend({
  requestId: optionalText,
  traceId: optionalText,
  userId: optionalText,
  workspace: optionalText,
  requestedTools: requestedToolsSchema,
  metadata: metadataSchema,
}).passthrough();

export const ToolRuntimeSpeechRequestSchema = z.object({
  input: requiredPromptText,
  surface: optionalText,
  requestedBy: optionalText,
  sessionId: optionalText,
  model: optionalText,
  voice: optionalText,
  voiceName: optionalText,
  languageCode: optionalText,
}).passthrough();

export const ToolRuntimePermissionResolveRequestSchema = z.object({
  id: requiredPromptText,
  approved: z.boolean(),
  sessionId: optionalText,
  surface: optionalText,
  requestedBy: optionalText,
  channel: optionalText,
  chatId: optionalText,
  threadId: optionalText,
  userId: optionalText,
}).passthrough();

export type ToolRuntimeExecuteRequestDto = z.output<typeof ToolRuntimeExecuteRequestSchema> & {
  category?: ToolCategory;
};

export type NexusExecuteRequestDto = z.output<typeof NexusExecuteRequestSchema> & {
  category?: ToolCategory;
};

export type ToolRuntimeSpeechRequestDto = z.output<typeof ToolRuntimeSpeechRequestSchema>;
export type ToolRuntimePermissionResolveRequestDto = z.output<typeof ToolRuntimePermissionResolveRequestSchema>;

export const EchoExecuteRequestSchema = ToolRuntimeExecuteRequestSchema;
export const EchoSpeechRequestSchema = ToolRuntimeSpeechRequestSchema;
export const EchoPermissionResolveRequestSchema = ToolRuntimePermissionResolveRequestSchema;

export type EchoExecuteRequestDto = ToolRuntimeExecuteRequestDto;
export type EchoSpeechRequestDto = ToolRuntimeSpeechRequestDto;
export type EchoPermissionResolveRequestDto = ToolRuntimePermissionResolveRequestDto;

export type ZavorthControlRouteParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function parseZavorthControlRouteBody<T>(
  schema: ZodType<T>,
  body: unknown,
  fallbackError: string,
): ZavorthControlRouteParseResult<T> {
  const result = schema.safeParse(body);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return {
    ok: false,
    error: resolveValidationMessage(result.error.issues[0]?.path?.[0], fallbackError),
  };
}

function resolveValidationMessage(field: unknown, fallbackError: string): string {
  if (field === 'prompt') {
    return 'Field "prompt" is required.';
  }
  if (field === 'input') {
    return 'Field "input" is required.';
  }
  if (field === 'id' || field === 'approved') {
    return 'Fields "id" (string) and "approved" (boolean) are required.';
  }
  return fallbackError;
}
