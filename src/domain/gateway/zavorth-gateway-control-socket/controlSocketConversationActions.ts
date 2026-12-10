/**
 * Canonical approval action execution for the conversation plane. Both the
 * control socket fallback executor and the web-app application factory parse
 * and execute approved actions through this module.
 */
import type { GatewayControlSocketDeps } from './controlSocketTypes.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../bootstrap/ServiceTokens.js';
import type {
  ClientId,
  ConversationId,
  MessageId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  ApprovalPreExecutionError,
  buildApprovalIdempotencyKey,
  GatewayConversationApprovalService,
  type ApprovalExecutionContext,
  type ConversationApprovalRecord,
} from '../application/GatewayConversationApprovalService.js';
import type { GatewayConversationService } from '../application/GatewayConversationService.js';
import { resolveGatewaySessionGroupCatalog } from '../application/GatewaySessionGroupCatalogService.js';
import { handleCronManage } from './controlSocketCronManage.js';
import { handleRoomSend } from './controlSocketRoom.js';
import { GatewayRoomContentRoutingService } from '../application/GatewayRoomContentRoutingService.js';
import { ZavorthLlmRuntimeService } from '../../providers/application/services/ZavorthLlmRuntimeService.js';
import {
  publishConversationSendReceipt,
  resolveConversationAuthContext,
  resolveConversationService,
  resolveRealtimeService,
  resolveThreadService,
} from './controlSocketConversationSupport.js';

const roomContentRouter = new GatewayRoomContentRoutingService(new ZavorthLlmRuntimeService());

export type ApprovedConversationAction =
  | {
      readonly kind: 'surface_command';
      readonly text: string;
      readonly sessionId: string;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'selfmod_apply';
      readonly previewId: string;
      readonly sessionId: string;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'selfmod_rollback';
      readonly changeId: string;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'capability_enable';
      readonly capabilityId: string;
      readonly sessionId: string;
      readonly scope: string | null;
      readonly reason: string | null;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'capability_disable';
      readonly capabilityId: string;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'runtime_mode_set';
      readonly mode: string;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'runtime_mode_escalation_resolve';
      readonly requestId: string;
      readonly decision: 'approve' | 'reject';
      readonly scope: string | null;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'approval_resolve';
      readonly approvalId: string;
      readonly decision: 'approve' | 'reject';
      readonly sessionId: string;
      readonly scope: string | null;
      readonly approvalCode: string | null;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'chat_send';
      readonly sessionId: string;
      readonly message: string;
      readonly platform: string;
      readonly payload: Record<string, unknown>;
    }
  | {
      readonly kind: 'conversation_send';
      readonly conversationId: ConversationId;
      readonly body: string;
      readonly threadId: string | null;
      readonly platform: string;
      readonly payload: Record<string, unknown>;
    }
  | {
      readonly kind: 'room_send';
      readonly groupId: string;
      readonly message: string;
      readonly payload: Record<string, unknown>;
    }
  | {
      readonly kind: 'session_patch';
      readonly sessionId: string;
      readonly label?: string | null;
      readonly workspaceHint?: string | null;
      readonly pinned?: boolean;
      readonly modelProfile?: string | null;
    }
  | {
      readonly kind: 'chat_abort';
      readonly sessionId: string;
      readonly requestedBy: string | null;
    }
  | {
      readonly kind: 'cron_manage';
      readonly params: Record<string, unknown>;
      readonly requestedBy: string | null;
    };

function readActionString(payload: Readonly<Record<string, unknown>>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return null;
}

function requireActionString(
  action: string,
  payload: Readonly<Record<string, unknown>>,
  ...keys: string[]
): string {
  const value = readActionString(payload, ...keys);
  if (!value) {
    throw new ApprovalPreExecutionError(
      `Approved action "${action}" requires ${keys.join(' or ')}.`,
    );
  }
  return value;
}

function assertCanonicalActionOutcome(
  action: string,
  outcome: Record<string, unknown> | null | undefined,
): void {
  if (!outcome) {
    return;
  }
  if (outcome.ok === false || outcome.status === 'blocked') {
    const detail =
      (typeof outcome.error === 'string' && outcome.error.trim())
      || (typeof outcome.summary === 'string' && outcome.summary.trim())
      || (typeof outcome.message === 'string' && outcome.message.trim())
      || `Approved action "${action}" was rejected by canonical backend owner.`;
    throw new ApprovalPreExecutionError(detail);
  }
}

/**
 * Parses a persisted approval record into a validated, discriminated action
 * command so both the control socket fallback executor and the web-app deps
 * factory dispatch actions uniformly without unchecked casts or synthetic prompts.
 */
export function parseApprovedConversationAction(
  record: ConversationApprovalRecord,
  execContext?: ApprovalExecutionContext,
): ApprovedConversationAction {
  const action = String(record.action || '').trim();
  const payload: Record<string, unknown> = record.actionPayload && typeof record.actionPayload === 'object'
    ? { ...record.actionPayload }
    : {};
  const sessionId = readActionString(payload, 'sessionId') ?? String(record.conversationId);
  const requestedBy = execContext?.authContext.userId
    || String(record.decidedBy || record.requestedBy || '').trim()
    || null;

  if (action.startsWith('/') || action === 'command.exec') {
    const text = action.startsWith('/')
      ? action
      : requireActionString(action, payload, 'text', 'command');
    if (!text.startsWith('/')) {
      throw new ApprovalPreExecutionError(
        'Approved command.exec action requires text starting with a slash command.',
      );
    }
    return { kind: 'surface_command', text, sessionId, requestedBy };
  }

  switch (action) {
    case 'selfmod.apply':
      return {
        kind: 'selfmod_apply',
        previewId: requireActionString(action, payload, 'previewId'),
        sessionId,
        requestedBy,
      };
    case 'selfmod.rollback':
      return {
        kind: 'selfmod_rollback',
        changeId: requireActionString(action, payload, 'changeId'),
        requestedBy,
      };
    case 'capability.enable':
      return {
        kind: 'capability_enable',
        capabilityId: requireActionString(action, payload, 'capabilityId'),
        sessionId,
        scope: readActionString(payload, 'scope'),
        reason: readActionString(payload, 'reason'),
        requestedBy,
      };
    case 'capability.disable':
      return {
        kind: 'capability_disable',
        capabilityId: requireActionString(action, payload, 'capabilityId'),
        requestedBy,
      };
    case 'runtime.mode.set':
      return {
        kind: 'runtime_mode_set',
        mode: requireActionString(action, payload, 'mode'),
        requestedBy,
      };
    case 'runtime.modeEscalation.resolve':
      return {
        kind: 'runtime_mode_escalation_resolve',
        requestId: requireActionString(action, payload, 'requestId'),
        decision: readActionString(payload, 'decision') === 'reject' ? 'reject' : 'approve',
        scope: readActionString(payload, 'scope'),
        requestedBy,
      };
    case 'approval.resolve':
      return {
        kind: 'approval_resolve',
        approvalId: requireActionString(action, payload, 'approvalId'),
        decision: readActionString(payload, 'decision') === 'reject' ? 'reject' : 'approve',
        sessionId,
        scope: readActionString(payload, 'scope', 'mode'),
        approvalCode: readActionString(payload, 'approvalCode'),
        requestedBy,
      };
    case 'session.patch':
      return {
        kind: 'session_patch',
        sessionId,
        ...(payload.label !== undefined ? { label: typeof payload.label === 'string' ? payload.label : null } : {}),
        ...(payload.workspaceHint !== undefined
          ? { workspaceHint: typeof payload.workspaceHint === 'string' ? payload.workspaceHint : null }
          : {}),
        ...(typeof payload.pinned === 'boolean' ? { pinned: payload.pinned } : {}),
        ...(payload.modelProfile !== undefined
          ? { modelProfile: typeof payload.modelProfile === 'string' ? payload.modelProfile : null }
          : {}),
      };
    case 'chat.abort':
    case 'session.interrupt':
      return {
        kind: 'chat_abort',
        sessionId,
        requestedBy,
      };
    case 'cron.manage':
      return {
        kind: 'cron_manage',
        params: payload,
        requestedBy,
      };
    case 'conversation.send':
      return {
        kind: 'conversation_send',
        conversationId: (readActionString(payload, 'conversationId') ?? String(record.conversationId)) as ConversationId,
        body: requireActionString(action, payload, 'body', 'message', 'text'),
        threadId: readActionString(payload, 'threadId'),
        platform: readActionString(payload, 'platform') ?? 'gateway',
        payload,
      };
    case 'room.send':
      return {
        kind: 'room_send',
        groupId: requireActionString(action, payload, 'groupId', 'id'),
        message: requireActionString(action, payload, 'message', 'text', 'body', 'content'),
        payload,
      };
    case 'chat.send':
      return {
        kind: 'chat_send',
        sessionId,
        message: requireActionString(action, payload, 'message', 'text', 'content', 'prompt'),
        platform: readActionString(payload, 'platform') ?? 'gateway',
        payload,
      };
    default:
      throw new ApprovalPreExecutionError(
        `Approved action "${action || '(empty)'}" has no registered canonical backend owner.`,
      );
  }
}

async function executeApprovedConversationActionWithDeps(
  deps: GatewayControlSocketDeps,
  record: ConversationApprovalRecord,
  context?: ApprovalExecutionContext,
): Promise<void> {
  const command = parseApprovedConversationAction(record, context);
  const idempotencyKey = context?.idempotencyKey ?? buildApprovalIdempotencyKey(record);
  const authContext = context?.authContext ?? resolveConversationAuthContext(deps);

  switch (command.kind) {
    case 'surface_command': {
      if (typeof deps.executeSurfaceCommand !== 'function') {
        throw new ApprovalPreExecutionError('Surface command execution is unavailable on this control socket.');
      }
      const outcome = await deps.executeSurfaceCommand({
        text: command.text,
        sessionId: command.sessionId,
        requestedBy: command.requestedBy,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'selfmod_apply': {
      const outcome = await deps.applySelfmod({
        previewId: command.previewId,
        sessionId: command.sessionId,
        requestedBy: command.requestedBy,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'selfmod_rollback': {
      const outcome = await deps.rollbackSelfmod({
        changeId: command.changeId,
        requestedBy: command.requestedBy,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'capability_enable': {
      const outcome = await deps.enableCapability({
        capabilityId: command.capabilityId,
        sessionId: command.sessionId,
        scope: command.scope,
        reason: command.reason,
        requestedBy: command.requestedBy,
        sourceSurface: 'gateway-approval',
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'capability_disable': {
      const outcome = await deps.disableCapability({
        capabilityId: command.capabilityId,
        requestedBy: command.requestedBy,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'runtime_mode_set': {
      const outcome = await deps.setProductMode({
        mode: command.mode,
        requestedBy: command.requestedBy,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'runtime_mode_escalation_resolve': {
      const outcome = await deps.resolveModeEscalation({
        requestId: command.requestId,
        decision: command.decision,
        scope: command.scope,
        requestedBy: command.requestedBy,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'approval_resolve': {
      const outcome = await deps.resolveApproval({
        approvalId: command.approvalId,
        decision: command.decision,
        sessionId: command.sessionId,
        scope: command.scope,
        approvalCode: command.approvalCode,
        requestedBy: command.requestedBy,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'session_patch': {
      const outcome = await deps.patchSession({
        sessionId: command.sessionId,
        label: command.label,
        workspaceHint: command.workspaceHint,
        pinned: command.pinned,
        modelProfile: command.modelProfile,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'chat_abort': {
      const outcome = await deps.abortChat({
        sessionId: command.sessionId,
        requestedBy: command.requestedBy,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'cron_manage': {
      const outcome = await handleCronManage(command.params, {
        getUserId: () => command.requestedBy || authContext.userId,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
    case 'conversation_send': {
      if (command.threadId) {
        resolveThreadService(deps).assertThreadRoot(
          authContext,
          command.conversationId,
          command.threadId as MessageId,
        );
      }
      const conversationService = resolveConversationService(deps);
      const receipt = await conversationService.sendMessage(
        authContext,
        {
          conversationId: command.conversationId,
          clientId: idempotencyKey as ClientId,
          body: command.body,
          threadId: command.threadId,
        },
        async () => deps.processChatSend({
          ...command.payload,
          sessionId: String(command.conversationId),
          message: command.body,
          text: command.body,
          platform: command.platform,
          idempotencyKey,
        }),
      );
      publishConversationSendReceipt(deps, authContext, {
        conversationId: command.conversationId,
        threadId: command.threadId,
        body: command.body,
        receipt,
      });
      return;
    }
    case 'room_send': {
      const outcome = await handleRoomSend({
        params: {
          ...command.payload,
          groupId: command.groupId,
          message: command.message,
          clientId: idempotencyKey,
        },
        catalog: resolveGatewaySessionGroupCatalog(),
        processChatSend: deps.processChatSend,
        contentRouter: deps.roomContentRouter ?? roomContentRouter,
        routing: deps.roomRouting,
      });
      assertCanonicalActionOutcome(record.action, outcome as Record<string, unknown>);
      return;
    }
    case 'chat_send': {
      const outcome = await deps.processChatSend({
        ...command.payload,
        sessionId: command.sessionId,
        message: command.message,
        platform: command.platform,
        clientId: idempotencyKey,
        idempotencyKey,
        requestedBy: authContext.userId,
      });
      assertCanonicalActionOutcome(record.action, outcome);
      return;
    }
  }
}

const defaultGatewayApprovalServices = new WeakMap<
  GatewayConversationService,
  { service: GatewayConversationApprovalService; depsRef: { current: GatewayControlSocketDeps } }
>();

export function resolveApprovalService(deps: GatewayControlSocketDeps): GatewayConversationApprovalService {
  if (deps.conversationApprovalService) return deps.conversationApprovalService;
  const conversationService = resolveConversationService(deps);
  const existing = defaultGatewayApprovalServices.get(conversationService);
  if (existing) {
    existing.depsRef.current = deps;
    return existing.service;
  }
  const depsRef = { current: deps };
  const canonicalDecisionService = ServiceRegistry.has(ServiceTokens.DecisionService)
    ? ServiceRegistry.get(ServiceTokens.DecisionService)
    : undefined;
  const service = new GatewayConversationApprovalService(
    conversationService,
    resolveRealtimeService(deps),
    {
      decisionService: canonicalDecisionService,
      dbPath: canonicalDecisionService ? undefined : 'data/runtime/decisions.sqlite',
      actionExecutor: {
        execute: (record, context) =>
          executeApprovedConversationActionWithDeps(depsRef.current, record, context),
      },
    },
  );
  defaultGatewayApprovalServices.set(conversationService, { service, depsRef });
  return service;
}
