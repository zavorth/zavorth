/**
 * A2aProtocol (P9/A2A) — the Agent2Agent 1.0 wire contract for Zavorth.
 *
 * Zavorth speaks the open A2A protocol as a FIRST-CLASS channel plugin — every
 * A2A-compatible agent in the world can hand Zavorth a task, and Zavorth can
 * hand tasks to configured peers. Everything on the wire is validated
 * fail-closed with Zod before it touches the agent — an untrusted peer is a
 * foreign HTTP client, and the boundary is here.
 *
 * Wire shape (JSON-RPC 2.0 over HTTP, per the A2A 1.0 spec):
 *   message/send             → reply: Message (sync) or Task (async)
 *   message/stream           → SSE frames of a Task or Message events
 *   tasks/get                → Task by id
 *   tasks/list               → visible tasks (ids only, no bodies)
 *   tasks/cancel             → Task with state canceled
 *   tasks/subscribe          → SSE frames for an existing task
 *   tasks/pushNotificationConfig/set|get  → webhook callbacks for updates
 *
 * The Agent Card (the public self-description) is served at the well-known
 * path and through this channel's webhook route.
 */

import { z } from 'zod';

/** JSON-RPC 2.0 error codes used by the A2A surface. */
export const A2A_RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  TASK_NOT_FOUND: -32001,
  TASK_NOT_CANCELABLE: -32002,
  UNAUTHORIZED: -32003,
} as const;

export type A2aRpcErrorCode = (typeof A2A_RPC_ERRORS)[keyof typeof A2A_RPC_ERRORS];

/** A2A task lifecycle states (the spec's closed vocabulary). */
export const A2A_TASK_STATES = [
  'submitted',
  'working',
  'input-required',
  'completed',
  'failed',
  'canceled',
] as const;

export const a2aTaskStateSchema = z.enum(A2A_TASK_STATES);

export type A2aTaskState = z.infer<typeof a2aTaskStateSchema>;

/** Text part — the only part Zavorth accepts on the wire (honest surface). */
export const a2aTextPartSchema = z.object({
  kind: z.literal('text'),
  text: z.string().min(1),
});

export type A2aTextPart = z.infer<typeof a2aTextPartSchema>;

export const a2aMessageSchema = z.object({
  role: z.enum(['user', 'agent']),
  messageId: z.string().min(1),
  parts: z.array(a2aTextPartSchema).min(1),
  /** The sender's declared identity — trusted for routing, never for auth. */
  metadata: z
    .object({
      callerName: z.string().min(1).optional(),
      contextId: z.string().min(1).optional(),
    })
    .optional(),
});

export type A2aMessage = z.infer<typeof a2aMessageSchema>;

export const a2aArtifactSchema = z.object({
  artifactId: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  parts: z.array(a2aTextPartSchema).min(1),
});

export type A2aArtifact = z.infer<typeof a2aArtifactSchema>;

export const a2aTaskStatusSchema = z.object({
  state: a2aTaskStateSchema,
  message: a2aMessageSchema.optional(),
  artifacts: z.array(a2aArtifactSchema).optional(),
});

export const a2aTaskSchema = z.object({
  id: z.string().min(1),
  contextId: z.string().min(1),
  status: a2aTaskStatusSchema,
  /** Present when the task carries history (stateTransitionHistory). */
  history: z.array(a2aMessageSchema).optional(),
});

export type A2aTask = z.infer<typeof a2aTaskSchema>;

/**
 * message/send params — a peer hands Zavorth a message.
 * contextId is optional on the first send; Zavorth derives one when absent.
 */
export const a2aMessageSendParamsSchema = z.object({
  message: a2aMessageSchema,
  configuration: z.record(z.string(), z.unknown()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type A2aMessageSendParams = z.infer<typeof a2aMessageSendParamsSchema>;

export const a2aTaskIdParamsSchema = z.object({
  id: z.string().min(1),
});

export const a2aTaskListParamsSchema = z.object({}).passthrough();

export const a2aTaskPushConfigSchema = z.object({
  taskId: z.string().min(1).optional(),
  url: z.string().url(),
  token: z.string().min(1).optional(),
});

export const a2aRpcMethodSchema = z.enum([
  'message/send',
  'message/stream',
  'tasks/get',
  'tasks/list',
  'tasks/cancel',
  'tasks/subscribe',
  'tasks/pushNotificationConfig/set',
  'tasks/pushNotificationConfig/get',
]);

export type A2aRpcMethod = z.infer<typeof a2aRpcMethodSchema>;

/** The inbound JSON-RPC request envelope. */
export const a2aRpcRequestSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: a2aRpcMethodSchema,
  params: z.unknown(),
});

export type A2aRpcRequest = z.infer<typeof a2aRpcRequestSchema>;

/** The JSON-RPC response envelope Zavorth emits. */
export interface A2aRpcResponse {
  jsonrpc: '2.0';
  id?: string | number | null;
  result?: unknown;
  error?: {
    code: A2aRpcErrorCode;
    message: string;
    data?: unknown;
  };
}

/** The public Agent Card (self-description served at the well-known path). */
export const a2aAgentCardSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  url: z.string().url(),
  version: z.string().min(1),
  capabilities: z.object({
    streaming: z.boolean(),
    pushNotifications: z.boolean(),
    stateTransitionHistory: z.boolean(),
  }),
  defaultInputModes: z.array(z.string()),
  defaultOutputModes: z.array(z.string()),
  skills: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      description: z.string().min(1),
    }),
  ),
  preferredTransport: z.literal('JSONRPC'),
  securitySchemes: z.record(z.string(), z.unknown()).optional(),
});

export type A2aAgentCard = z.infer<typeof a2aAgentCardSchema>;

/**
 * Extracts the human text from a validated message (the parts Zavorth
 * actually processes — everything else is transport metadata).
 */
export function extractA2aMessageText(message: A2aMessage): string {
  return message.parts
    .map((part) => part.text)
    .filter((text) => text.trim().length > 0)
    .join('\n')
    .trim();
}

/** Builds a JSON-RPC error response. */
export function a2aRpcError(
  id: string | number | null | undefined,
  code: A2aRpcErrorCode,
  message: string,
  data?: unknown,
): A2aRpcResponse {
  return {
    jsonrpc: '2.0',
    ...(id === undefined ? {} : { id }),
    error: { code, message, ...(data === undefined ? {} : { data }) },
  };
}

/** Builds a JSON-RPC success response. */
export function a2aRpcResult(id: string | number | null | undefined, result: unknown): A2aRpcResponse {
  return {
    jsonrpc: '2.0',
    ...(id === undefined ? {} : { id }),
    result,
  };
}

/** Server-sent-event frame shape for the streaming methods. */
export interface A2aSseEvent {
  event: 'status-update' | 'artifact-update' | 'message' | 'error' | 'done';
  data: unknown;
}
