import { z } from 'zod';
import type {
  WidgetStateRecord,
  SetWidgetStateInput,
  PatchWidgetStateInput,
} from '../../widgets/SurfaceWidgetStore.js';

export const PRISM_STATE_CHANNEL = 'zavorth.prism.state';

/**
 * Maximum allowable payload size (in bytes) for incoming widget state messages.
 */
export const PRISM_MAX_PAYLOAD_BYTES = 64 * 1024; // 64 KB

/**
 * Inbound messages from sandboxed iframe widget to host runtime.
 */
export const PrismInboundGetSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('get'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
});

export const PrismInboundSetSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('set'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
  state: z.record(z.string(), z.unknown()),
  expectedVersion: z.number().int().nonnegative().optional(),
  ttlMs: z.number().int().positive().optional(),
  userActivation: z.boolean().optional(),
});

export const PrismInboundPatchSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('patch'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
  patch: z.record(z.string(), z.unknown()),
  expectedVersion: z.number().int().nonnegative().optional(),
  ttlMs: z.number().int().positive().optional(),
  userActivation: z.boolean().optional(),
});

export const PrismInboundSubscribeSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('subscribe'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
});

export const PrismInboundUnsubscribeSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('unsubscribe'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
});

export const PrismInboundActionSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('action'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
  action: z.string().min(1),
  payload: z.unknown().optional(),
  displayKind: z.enum(['hidden', 'visible']).optional(),
  userActivation: z.boolean().optional(),
});

export const PrismInboundPromptSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('prompt'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
  text: z.string().min(1),
  displayKind: z.enum(['hidden', 'visible']).optional(),
  userActivation: z.boolean().optional(),
});

export const PrismInboundResourceSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('resource'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
  resourceType: z.string().min(1),
  uri: z.string().min(1),
});

export const PrismInboundClientErrorSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('client_error'),
  widgetId: z.string().min(1),
  sessionId: z.string().min(1),
  tenantId: z.string().optional(),
  errorType: z.enum(['render_error', 'runtime_error', 'unhandled_rejection']),
  message: z.string().min(1),
  stack: z.string().optional(),
  line: z.number().int().optional(),
  column: z.number().int().optional(),
});

export const PrismInboundMessageSchema = z.discriminatedUnion('type', [
  PrismInboundGetSchema,
  PrismInboundSetSchema,
  PrismInboundPatchSchema,
  PrismInboundSubscribeSchema,
  PrismInboundUnsubscribeSchema,
  PrismInboundActionSchema,
  PrismInboundPromptSchema,
  PrismInboundResourceSchema,
  PrismInboundClientErrorSchema,
]);

export type PrismInboundMessage = z.infer<typeof PrismInboundMessageSchema>;
export type PrismInboundType = PrismInboundMessage['type'];

/**
 * Outbound messages from host runtime to sandboxed iframe widget.
 */
export const PrismOutboundStateUpdateSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('state_update'),
  widgetId: z.string(),
  sessionId: z.string(),
  tenantId: z.string(),
  state: z.record(z.string(), z.unknown()),
  version: z.number().int().positive(),
  updatedAt: z.string(),
});

export const PrismOutboundStateErrorSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('state_error'),
  widgetId: z.string(),
  error: z.string(),
  code: z.string(),
});

export const PrismOutboundActionAckSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('action_ack'),
  widgetId: z.string(),
  actionId: z.string(),
  status: z.enum(['accepted', 'rejected', 'queued']),
  error: z.string().optional(),
});

export const PrismOutboundPromptAckSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('prompt_ack'),
  widgetId: z.string(),
  promptId: z.string(),
  status: z.enum(['accepted', 'rejected']),
  error: z.string().optional(),
});

export const PrismOutboundResourceResponseSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('resource_response'),
  widgetId: z.string(),
  resourceType: z.string(),
  uri: z.string(),
  data: z.unknown().optional(),
  error: z.string().optional(),
});

export const PrismOutboundSelfHealingSchema = z.object({
  channel: z.literal(PRISM_STATE_CHANNEL),
  type: z.literal('self_healing'),
  widgetId: z.string(),
  sessionId: z.string(),
  action: z.enum(['morph_template', 'patch_state', 'reload']),
  suggestedTemplate: z.string().optional(),
  patch: z.record(z.string(), z.unknown()).optional(),
  message: z.string().optional(),
});

export const PrismOutboundMessageSchema = z.discriminatedUnion('type', [
  PrismOutboundStateUpdateSchema,
  PrismOutboundStateErrorSchema,
  PrismOutboundActionAckSchema,
  PrismOutboundPromptAckSchema,
  PrismOutboundResourceResponseSchema,
  PrismOutboundSelfHealingSchema,
]);

export type PrismOutboundMessage = z.infer<typeof PrismOutboundMessageSchema>;

export interface PrismMessageSender {
  postMessage(message: unknown, targetOrigin?: string): void;
}

export interface PrismPostMessageResult {
  readonly success: boolean;
  readonly code: string;
  readonly error?: string;
  readonly response?: PrismOutboundMessage;
}

export interface IPrismStateBridgePort {
  getState(widgetId: string, sessionId: string, tenantId?: string): Promise<WidgetStateRecord | null>;
  setState(input: SetWidgetStateInput): Promise<WidgetStateRecord>;
  patchState(input: PatchWidgetStateInput): Promise<WidgetStateRecord>;
  deleteState(widgetId: string, sessionId: string, tenantId?: string): Promise<boolean>;
  deleteSessionStates(sessionId: string, tenantId?: string): Promise<number>;
  pruneExpiredStates(): Promise<number>;
  listStates(sessionId: string, tenantId?: string): Promise<readonly WidgetStateRecord[]>;
}

export interface IPrismStateService extends IPrismStateBridgePort {
  handlePostMessage(raw: unknown, sender?: PrismMessageSender): Promise<PrismPostMessageResult>;
  subscribeToWidget(widgetId: string, sessionId: string, listener: (record: WidgetStateRecord) => void): () => void;
  getListenerCount(widgetId: string, sessionId: string): number;
}

export type IWidgetStateBridgeService = IPrismStateService;

