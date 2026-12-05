
import { normalizeGatewayControlReplayMode } from './controlSocketProtocol.js';
import type {
  GatewayCallerAuthContext,
  GatewayCodexControlHandlerLike,
  GatewayConnectionState,
  GatewayControlReplayMode,
  GatewayControlSocketDeps,
  GatewayControlSocketRequest,
  GatewayControlSocketSendError,
  GatewayControlSocketSendResponse,
} from './controlSocketTypes.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../bootstrap/ServiceTokens.js';
import { InterjectionQueue } from '../../execution/infrastructure/agent/InterjectionQueue.js';
import type {
  SessionSteerAction,
  SessionSteerInput,
  SessionSteerResult,
} from '../../shared/ports/executionPorts.js';
import type { ZavorthGatewayRuntimeSnapshot } from '../application/ZavorthGatewayRuntimeService.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { DesktopSessionResumeCompactionService } from '../../surface/infrastructure/adapters/desktop-bridge/DesktopSessionResumeCompactionService.js';
import { DesktopConfigBridgeService } from '../../surface/infrastructure/adapters/desktop-bridge/DesktopConfigBridgeService.js';
import { resolveGatewayAgentDirectory } from '../application/GatewayAgentDirectoryService.js';
import { resolveGatewaySessionGroupCatalog } from '../application/GatewaySessionGroupCatalogService.js';
import { resolveGatewayRoomTranscriptService } from '../application/GatewayRoomTranscriptService.js';
import { resolveGatewayRoomHandoffService } from '../application/GatewayRoomHandoffService.js';
import { resolveGatewayRoomGroupManageService } from '../application/GatewayRoomGroupManageService.js';
import { GatewayRoomContentRoutingService } from '../application/GatewayRoomContentRoutingService.js';
import { GatewayRoomGroupManageTool } from '../application/GatewayRoomGroupManageTool.js';
import { ZavorthLlmRuntimeService } from '../../providers/application/services/ZavorthLlmRuntimeService.js';
import type { GatewayRoomMember, GatewayRoomRoutingPolicy } from '../application/GatewayRoomRoutingService.js';
import path from 'node:path';
import { envEntry } from '@zavorth/config/processEnvironment.js';
import { handleCronManage } from './controlSocketCronManage.js';
import { GatewayMcpControlHandler } from './controlSocketMcpManage.js';
import { GatewayOAuthControlHandler } from './controlSocketOAuthManage.js';
import { GatewayOpsControlHandler } from './controlSocketOpsManage.js';
import { GatewayCockpitControlHandler } from './controlSocketCockpitManage.js';
import { handlePersonasMethod, isPersonasMethod } from './controlSocketPersonasDispatch.js';
import { GatewayRoomSendError, handleRoomSend } from './controlSocketRoom.js';
import {
  GatewayConversationError,
  GatewayConversationService,
  requireChannelVisibility,
  requireConversationMemberRole,
  requireConversationMemberType,
  type ConversationAuthContext,
  type ConversationSendReceipt,
} from '../application/GatewayConversationService.js';
import {
  GatewayConversationRealtimeService,
  requirePresenceStatus,
  type ChannelReadState,
  type ThreadReadState,
} from '../application/GatewayConversationRealtimeService.js';
import {
  parseOptionalBoolean,
  parseOptionalMessageId,
  parseOptionalTimestamp,
  requireMessageId,
} from './conversationRealtimeValidation.js';
import { GatewayThreadPinFollowService } from '../application/GatewayThreadPinFollowService.js';
import {
  ApprovalPreExecutionError,
  buildApprovalIdempotencyKey,
  GatewayConversationApprovalService,
  type ApprovalExecutionContext,
  type ConversationApprovalRecord,
} from '../application/GatewayConversationApprovalService.js';
import { SqliteGatewayConversationStore } from '../infrastructure/SqliteGatewayConversationStore.js';
import type {
  ClientId,
  ConversationId,
  ConversationMemberRole,
  ConversationMemberType,
  MessageId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  STUDIO_CANVAS_DOCUMENT_MAX_CHARS,
  STUDIO_CANVAS_PROMPT_MAX_CHARS,
} from '../../../contracts/design/StudioCanvasContract.js';

function parseGatewayControlSocketRequest(rawMessage: string): GatewayControlSocketRequest {
  return JSON.parse(rawMessage);
}

function readCanvasSessionId(params: Record<string, unknown>): string | null {
  if (typeof params.sessionId !== 'string') return null;
  const sessionId = params.sessionId.trim();
  return sessionId.length > 0 && sessionId.length <= 256 ? sessionId : null;
}

function getRequestParams(request: GatewayControlSocketRequest): Record<string, unknown> {
  return request.params && typeof request.params === 'object'
    ? request.params
    : {};
}

function getTargetSessionId(params: Record<string, unknown>, state: GatewayConnectionState): string {
  return String(params.sessionId || '').trim() || state.sessionId;
}

/**
 * The routing policy of a room as it arrives on the wire. An unknown value is
 * passed through on purpose: the catalog rejects it with a clear message
 * instead of the gateway quietly normalizing it to a policy nobody asked for.
 */
function readRoutingPolicy(value: unknown): GatewayRoomRoutingPolicy | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'string') {
    return value as GatewayRoomRoutingPolicy;
  }
  throw new Error('routing must be one of everyone, lead or auto.');
}

function readRoomMembers(value: unknown): readonly GatewayRoomMember[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new Error('members must be an array.');
  }
  return value.map((entry) => {
    if (typeof entry === 'string') {
      return { sessionId: entry };
    }
    if (entry && typeof entry === 'object' && 'sessionId' in entry) {
      const record = entry as { sessionId?: unknown; name?: unknown; role?: unknown; agentId?: unknown };
      return {
        sessionId: String(record.sessionId ?? ''),
        ...(typeof record.name === 'string' ? { name: record.name } : {}),
        ...(typeof record.role === 'string' ? { role: record.role } : {}),
        ...(typeof record.agentId === 'string' ? { agentId: record.agentId } : {}),
      };
    }
    throw new Error('Each room member must be a string or an object with sessionId.');
  });
}

/**
 * A session id on the wire. Absent keeps the current value, a string sets it
 * and null clears it. The distinction matters: clearing the leader of a `lead`
 * room has to be rejected, not silently ignored.
 */
function readOptionalSessionId(value: unknown, field: string): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value === 'string') {
    return value;
  }
  throw new Error(`${field} must be a session id string or null.`);
}

const ACTIVE_STEER_STATUSES = new Set([
  'running',
  'streaming',
  'tool-running',
  'awaiting-approval',
  'queued',
  'pending',
  'active',
  'in_progress',
]);

/** Content-based router for the `auto` policy without mentions. Created once
 * per module load; the LLM service reads the provider control plane on demand. */
const roomContentRouter = new GatewayRoomContentRoutingService(new ZavorthLlmRuntimeService());

/** Handoff service for bot-to-bot transfers (Phase 3). */
const roomHandoffService = resolveGatewayRoomHandoffService();

/** Room group manage service (Phase 4). */
const roomGroupManageService = resolveGatewayRoomGroupManageService();

/** Tool for agent-driven room management (group_manage tool). */
const roomGroupManageTool = new GatewayRoomGroupManageTool({
  execute: async (op, params) => {
    switch (op) {
      case 'create': {
        const catalog = resolveGatewaySessionGroupCatalog();
        return catalog.create({
          name: String(params.name || ''),
          sessionIds: Array.isArray(params.sessionIds)
            ? params.sessionIds.map((v) => String(v))
            : [],
          leaderSessionId: typeof params.leaderSessionId === 'string' ? params.leaderSessionId : null,
          routing: readRoutingPolicy(params.routing) ?? 'everyone',
        }) as Record<string, unknown>;
      }
      case 'invite': {
        const catalog = resolveGatewaySessionGroupCatalog();
        const groupId = String(params.groupId || '');
        const group = catalog.find(groupId);
        if (!group) {
          throw new Error(`Unknown session group: ${groupId}`);
        }
        const memberId = String(params.memberId || '');
        if (!memberId) {
          throw new Error('group_manage invite requires memberId.');
        }
        const existing = group.sessionIds.includes(memberId);
        if (existing) {
          return { ...group, ok: true, note: 'member already in group' };
        }
        return catalog.update(groupId, {
          sessionIds: [...group.sessionIds, memberId],
        }) as Record<string, unknown>;
      }
      case 'set_leader': {
        const catalog = resolveGatewaySessionGroupCatalog();
        const groupId = String(params.groupId || '');
        return catalog.update(groupId, {
          leaderSessionId: typeof params.leaderSessionId === 'string' ? params.leaderSessionId : null,
        }) as Record<string, unknown>;
      }
      case 'set_policy': {
        const catalog = resolveGatewaySessionGroupCatalog();
        const groupId = String(params.groupId || '');
        return catalog.update(groupId, {
          routing: params.routing as 'everyone' | 'lead' | 'auto',
        }) as Record<string, unknown>;
      }
      case 'send': {
        const outcome = await handleRoomSend({
          params: {
            groupId: String(params.groupId || ''),
            message: String(params.message || ''),
            sessionId: params.sessionId,
            platform: 'web',
          },
          catalog: resolveGatewaySessionGroupCatalog(),
          transcript: resolveGatewayRoomTranscriptService(),
          processChatSend: (body: Record<string, unknown>) => {
            // This is called from within the gateway context; we delegate to
            // the caller's processChatSend via a closure captured below.
            throw new Error('processChatSend must be provided via context');
          },
          subscribeRealtime: undefined,
          contentRouter: roomContentRouter,
          handoffService: roomHandoffService,
          sendEvent: undefined,
        });
        return outcome as Record<string, unknown>;
      }
      default:
        throw new Error(`Unknown group_manage op: ${op}`);
    }
  },
});


interface GatewaySteerTarget {
  steer(input: {
    action?: SessionSteerAction;
    runId?: string | null;
    sessionId?: string | null;
    text: string;
    source?: string | null;
    steeringId?: string | null;
    queueItemId?: string | null;
    replaceTargetId?: string | null;
    metadata?: Record<string, unknown>;
  }): {
    ok: boolean;
    run?: { id?: string } | null;
    steering?: { id?: string } | null;
    error?: string | null;
  };
}

type SteerCapableControlSocketDeps = GatewayControlSocketDeps & {
  steerSession?: (input: SessionSteerInput) => Promise<SessionSteerResult> | SessionSteerResult;
  agentGateway?: GatewaySteerTarget | null;
  getAgentGateway?: () => GatewaySteerTarget | null | undefined;
};

interface CanonicalSteerSnapshot {
  agentRuntime?: {
    activeRun?: { id?: string; status?: string } | null;
  } | null;
  session?: {
    tasks?: Array<{ id?: string; status?: string }> | null;
  } | null;
}

function parseSteerAction(rawAction: unknown): SessionSteerAction | null {
  if (rawAction === undefined || rawAction === null || String(rawAction).trim() === '') {
    return 'add';
  }
  const normalized = String(rawAction).trim().toLowerCase();
  if (normalized === 'add' || normalized === 'cancel' || normalized === 'replace') {
    return normalized;
  }
  return null;
}

function parseSessionSteerInput(
  params: Record<string, unknown>,
  targetSessionId: string,
):
  | { ok: true; value: SessionSteerInput }
  | { ok: false; code: string; message: string } {
  const action = parseSteerAction(params.action);
  if (!action) {
    return {
      ok: false,
      code: 'invalid_params',
      message: 'agent.steer action must be add, replace, or cancel.',
    };
  }

  const rawText = String(
    params.text ?? params.prompt ?? params.message ?? params.directive ?? params.instruction ?? '',
  ).trim();
  const steeringId = String(params.steeringId ?? params.steering_id ?? '').trim() || null;
  const queueItemId = String(params.queueItemId ?? params.queue_item_id ?? '').trim() || null;
  const replaceTargetId =
    String(params.replaceTargetId ?? params.replace_target_id ?? '').trim() || null;

  if ((action === 'add' || action === 'replace') && !rawText) {
    return {
      ok: false,
      code: 'invalid_params',
      message: 'agent.steer requires a non-empty text directive.',
    };
  }
  if (action === 'cancel' && !steeringId && !queueItemId) {
    return {
      ok: false,
      code: 'invalid_params',
      message: 'agent.steer cancel requires steeringId or queueItemId.',
    };
  }

  const rawMetadata =
    params.metadata && typeof params.metadata === 'object' && !Array.isArray(params.metadata)
      ? (params.metadata as Record<string, unknown>)
      : undefined;

  return {
    ok: true,
    value: {
      sessionId: targetSessionId,
      runId: String(params.runId ?? params.run_id ?? '').trim() || null,
      text: rawText || 'Cancelled by operator.',
      action,
      source: String(params.source ?? 'control-socket').trim() || 'control-socket',
      steeringId,
      queueItemId,
      replaceTargetId,
      metadata: rawMetadata,
    },
  };
}

function resolveGatewaySteerTarget(deps: SteerCapableControlSocketDeps): GatewaySteerTarget | null {
  if (deps.agentGateway && typeof deps.agentGateway.steer === 'function') {
    return deps.agentGateway;
  }
  const resolvedFromGetter = deps.getAgentGateway?.();
  if (resolvedFromGetter && typeof resolvedFromGetter.steer === 'function') {
    return resolvedFromGetter;
  }
  if (ServiceRegistry.has(ServiceTokens.FoundationAgentGateway)) {
    const registered = ServiceRegistry.get(ServiceTokens.FoundationAgentGateway) as unknown as
      | GatewaySteerTarget
      | undefined;
    if (registered && typeof registered.steer === 'function') {
      return registered;
    }
  }
  return null;
}

async function detectActiveCanonicalRun(
  deps: GatewayControlSocketDeps,
  sessionId: string,
): Promise<{ active: boolean; runId: string | null }> {
  if (typeof deps.buildCanonicalState !== 'function') {
    return { active: false, runId: null };
  }
  const canonical = (await deps.buildCanonicalState(sessionId)) as unknown as
    | CanonicalSteerSnapshot
    | null
    | undefined;
  if (!canonical) {
    return { active: false, runId: null };
  }
  const activeRun = canonical.agentRuntime?.activeRun;
  if (
    activeRun &&
    typeof activeRun.status === 'string' &&
    ACTIVE_STEER_STATUSES.has(activeRun.status.trim().toLowerCase())
  ) {
    return {
      active: true,
      runId: activeRun.id ? String(activeRun.id) : null,
    };
  }
  const activeTask = canonical.session?.tasks?.find(
    (task) =>
      typeof task.status === 'string' &&
      ACTIVE_STEER_STATUSES.has(task.status.trim().toLowerCase()),
  );
  if (activeTask) {
    return {
      active: true,
      runId: activeTask.id ? String(activeTask.id) : null,
    };
  }
  return { active: false, runId: null };
}

function emitSteerSuccess(input: {
  requestId: string | null;
  result: SessionSteerResult;
  sendResponse: GatewayControlSocketSendResponse;
  sendEvent?: (type: string, payload: unknown) => void;
}): void {
  input.sendResponse(input.requestId, input.result);
  input.sendEvent?.('session.steered', {
    sessionId: input.result.sessionId,
    runId: input.result.runId ?? null,
    deliveryMode: input.result.deliveryMode,
    steeringId: input.result.steeringId ?? null,
    queueDepth: input.result.queueDepth,
  });
}

async function handleSessionSteerRequest(input: {
  requestId: string | null;
  params: Record<string, unknown>;
  targetSessionId: string;
  deps: GatewayControlSocketDeps;
  sendResponse: GatewayControlSocketSendResponse;
  sendError: GatewayControlSocketSendError;
  sendEvent?: (type: string, payload: unknown) => void;
}): Promise<void> {
  const parsed = parseSessionSteerInput(input.params, input.targetSessionId);
  if (parsed.ok === false) {
    input.sendError(input.requestId, parsed.code, parsed.message);
    return;
  }

  const steerInput = parsed.value;
  const steerDeps = input.deps as SteerCapableControlSocketDeps;

  if (typeof steerDeps.steerSession === 'function') {
    const delegated = await steerDeps.steerSession(steerInput);
    if (!delegated.ok || !delegated.steered) {
      input.sendError(
        input.requestId,
        delegated.errorCode ?? 'steer_rejected',
        delegated.reason ?? 'Failed to steer active session.',
      );
      return;
    }
    emitSteerSuccess({
      requestId: input.requestId,
      result: delegated,
      sendResponse: input.sendResponse,
      sendEvent: input.sendEvent,
    });
    return;
  }

  const gateway = resolveGatewaySteerTarget(steerDeps);
  if (gateway) {
    const gatewayResult = gateway.steer({
      action: steerInput.action,
      runId: steerInput.runId,
      sessionId: steerInput.sessionId,
      text: steerInput.text,
      source: steerInput.source,
      steeringId: steerInput.steeringId,
      queueItemId: steerInput.queueItemId,
      replaceTargetId: steerInput.replaceTargetId,
      metadata: steerInput.metadata,
    });
    if (gatewayResult.ok) {
      emitSteerSuccess({
        requestId: input.requestId,
        result: {
          ok: true,
          sessionId: input.targetSessionId,
          runId: gatewayResult.run?.id ?? steerInput.runId ?? null,
          steered: true,
          deliveryMode: 'live-run',
          steeringId: gatewayResult.steering?.id ?? steerInput.steeringId ?? undefined,
        },
        sendResponse: input.sendResponse,
        sendEvent: input.sendEvent,
      });
      return;
    }
    if (gatewayResult.error && gatewayResult.error !== 'active_run_not_found') {
      input.sendError(
        input.requestId,
        gatewayResult.error,
        `Cannot steer session "${input.targetSessionId}": ${gatewayResult.error}.`,
      );
      return;
    }
  }

  const canonical = await detectActiveCanonicalRun(input.deps, input.targetSessionId);
  if (canonical.active) {
    if (steerInput.action === 'cancel') {
      input.sendError(
        input.requestId,
        'steering_not_found',
        'Cancelling queued interjections requires an active managed agent run.',
      );
      return;
    }
    const item = InterjectionQueue.enqueue(
      steerInput.text,
      steerInput.source ?? 'control-socket',
    );
    emitSteerSuccess({
      requestId: input.requestId,
      result: {
        ok: true,
        sessionId: input.targetSessionId,
        runId: canonical.runId ?? steerInput.runId ?? null,
        steered: true,
        deliveryMode: 'interjection-queue',
        steeringId: item.id,
        queueDepth: InterjectionQueue.peekAll().length,
      },
      sendResponse: input.sendResponse,
      sendEvent: input.sendEvent,
    });
    return;
  }

  input.sendError(
    input.requestId,
    'active_run_not_found',
    `No active run or running task found for session "${input.targetSessionId}".`,
  );
}

async function buildRuntimeForSession(
  deps: GatewayControlSocketDeps,
  sessionId: string,
): Promise<ZavorthGatewayRuntimeSnapshot> {
  return deps.buildRuntime({
    sessionId,
    chatId: deps.getChatId(sessionId),
    userId: deps.getUserId(),
  });
}

/**
 * Detects database adapter failures so their raw SQL/schema details never
 * reach the client. Node's node:sqlite exposes ERR_SQLITE_ERROR plus errcode;
 * better-sqlite3-compatible adapters expose SQLITE_* codes or sqlMessage.
 */
function isStorageError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as Record<string, unknown>;
  const code = typeof record.code === 'string' ? record.code : '';
  return code === 'ERR_SQLITE_ERROR'
    || code.startsWith('SQLITE_')
    || typeof record.errcode === 'number'
    || typeof record.sqlMessage === 'string';
}

export async function handleGatewayControlSocketMessage(input: {
  rawMessage: string;
  state: GatewayConnectionState;
  deps: GatewayControlSocketDeps;
  activateSession: (sessionId: string, replayMode: GatewayControlReplayMode) => Promise<void>;
  sendResponse: GatewayControlSocketSendResponse;
  sendError: GatewayControlSocketSendError;
  /** Broadcasts a host event to every connected client. */
  sendEvent?: (type: string, payload: unknown) => void;
}): Promise<void> {
  let request: GatewayControlSocketRequest;
  try {
    request = parseGatewayControlSocketRequest(input.rawMessage);
  } catch (error: unknown) {input.sendError(null, 'invalid_json', 'Gateway message must be valid JSON.');
    return;
  }

  const method = String(request.method || '').trim();
  const params = getRequestParams(request);
  const requestId = request.id ? String(request.id) : null;
  const targetSessionId = getTargetSessionId(params, input.state);
  const callerContext = input.state.callerContext ?? null;

  if (callerContext?.isDeviceTokenAuth) {
    const scopeError = checkDeviceCallerScope(method, params, callerContext);
    if (scopeError) {
      input.sendError(requestId, 'caller_missing_scope', scopeError);
      return;
    }
  }

  try {
    if (method === 'hello') {
      // The connect-time runtime build already produced this session's control
      // plane; rebuilding the full canonical snapshot on demand made `hello`
      // hang on slow hosts for data that never changed within the connection.
      const controlPlane =
        input.state.controlPlane ??
        (await buildRuntimeForSession(input.deps, input.state.sessionId)).controlPlane;
      input.sendResponse(requestId, {
        sessionId: input.state.sessionId,
        chatId: input.deps.getChatId(input.state.sessionId),
        controlPlane,
      });
      return;
    }

    if (method === 'ping') {
      input.sendResponse(requestId, {
        pong: true,
        sessionId: input.state.sessionId,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    if (method === 'subscribe') {
      const replayMode = normalizeGatewayControlReplayMode(params.replayMode);
      await input.activateSession(targetSessionId, replayMode);
      input.sendResponse(requestId, {
        sessionId: input.state.sessionId,
        chatId: input.deps.getChatId(input.state.sessionId),
        replayMode,
      });
      return;
    }

    if (method === 'session.create') {
      const payload = await input.deps.spawnSession({
        sessionId: String(params.sessionId || '').trim() || input.state.sessionId,
        message: String(params.message || '').trim() || undefined,
        platform: String(params.platform || '').trim() || 'web',
      });
      const newSessionId = String((payload as { sessionId?: string; spawn?: { sessionId?: string } }).sessionId || (payload as { sessionId?: string; spawn?: { sessionId?: string } }).spawn?.sessionId || '').trim();
      if (newSessionId) {
        const createReplayMode = params.replayMode !== undefined
          ? normalizeGatewayControlReplayMode(params.replayMode)
          : 'full';
        await input.activateSession(newSessionId, createReplayMode);
      }
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'session.state') {
      const activate = params.activate === true;
      if (activate && targetSessionId !== input.state.sessionId) {
        await input.activateSession(
          targetSessionId,
          normalizeGatewayControlReplayMode(params.replayMode),
        );
      }
      const payload = await input.deps.buildCanonicalState(targetSessionId);
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'session.list') {
      const payload = await input.deps.buildCanonicalHistory(targetSessionId);
      input.sendResponse(requestId, {
        sessionId: targetSessionId,
        sessions: payload.sessions ?? payload.gatewaySessionTools?.sessions ?? [],
        sessionsSummary: payload.sessionsSummary,
        gatewaySessionTools: payload.gatewaySessionTools,
      });
      return;
    }

    if (method === 'session.patch') {
      const payload = await input.deps.patchSession({
        sessionId: targetSessionId,
        label: typeof params.label === 'string' ? params.label : (params.label === null ? null : undefined),
        workspaceHint: typeof params.workspaceHint === 'string' ? params.workspaceHint : (params.workspaceHint === null ? null : undefined),
        pinned: typeof params.pinned === 'boolean' ? params.pinned : undefined,
        modelProfile: typeof params.modelProfile === 'string' ? params.modelProfile : (params.modelProfile === null ? null : undefined),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'chat.history') {
      const payload = await input.deps.buildCanonicalHistory(targetSessionId);
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'chat.send') {
      let dispatchParams: Record<string, unknown>;
      try {
        const opsHandler = input.deps.opsControl ?? resolveDefaultOpsControlHandler(input.sendEvent);
        dispatchParams = enrichDispatchParamsWithUploads(params, opsHandler);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'invalid_params',
          error instanceof Error ? error.message : 'Invalid attachment upload receipt.',
        );
        return;
      }
      const clientId = typeof params.clientId === 'string' && params.clientId.trim()
        ? (params.clientId.trim() as ClientId)
        : null;
      const runChatSend = () => input.deps.processChatSend({
        ...dispatchParams,
        sessionId: targetSessionId,
        platform: String(params.platform || '').trim() || 'web',
      });
      let payload: Record<string, unknown>;
      if (clientId) {
        const authCtx = resolveConversationAuthContext(input.deps);
        const svc = resolveConversationService(input.deps);
        try {
          const outcome = await svc.executeIdempotent(
            authCtx,
            {
              clientId,
              fingerprint: JSON.stringify({
                method: 'chat.send',
                sessionId: targetSessionId,
                message: params.message ?? params.text ?? params.content ?? params.prompt ?? '',
                attachments: attachmentFingerprint(params.attachments),
              }),
            },
            runChatSend,
          );
          payload = outcome.result;
        } catch (error: unknown) {
          const code = error instanceof GatewayConversationError ? error.code : 'request_failed';
          input.sendError(requestId, code, error instanceof Error ? error.message : 'chat.send failed.');
          return;
        }
      } else {
        payload = await runChatSend();
      }
      const resultSessionId = String(payload.sessionId || '').trim() || targetSessionId;
      if (resultSessionId && resultSessionId !== input.state.sessionId) {
        await input.activateSession(resultSessionId, 'state');
      }
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'approval.list') {
      const payload = await input.deps.listApprovals(targetSessionId, Number(params.limit || 20) || 20);
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'approval.resolve') {
      const decision = String(params.decision || '').trim().toLowerCase();
      if (decision !== 'approve' && decision !== 'reject') {
        input.sendError(requestId, 'invalid_params', 'approval.resolve requires decision approve|reject.');
        return;
      }
      const payload = await input.deps.resolveApproval({
        approvalId: String(params.approvalId || '').trim(),
        decision,
        sessionId: targetSessionId,
        scope: String(params.scope || params.mode || '').trim() || null,
        approvalCode: String(params.approvalCode || '').trim() || null,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'artifact.list') {
      const payload = await input.deps.listArtifacts({
        sessionId: targetSessionId,
        toolRunId: String(params.toolRunId || '').trim() || null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'artifact.diff') {
      const toolRunId = String(params.toolRunId || '').trim();
      if (!toolRunId) {
        input.sendError(requestId, 'invalid_params', 'artifact.diff requires toolRunId.');
        return;
      }
      const payload = await input.deps.readArtifactDiff({
        sessionId: targetSessionId,
        toolRunId,
        path: String(params.path || '').trim() || null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'memory.recall.preview') {
      const payload = await input.deps.previewMemoryRecall({
        sessionId: targetSessionId,
        query: String(params.query || params.q || '').trim() || null,
        limit: Number(params.limit || 0) || null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'memory.sources.list') {
      const payload = await input.deps.listMemorySources({
        sessionId: targetSessionId,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'runtime.mode.get') {
      const payload = await input.deps.getProductMode();
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'runtime.mode.set') {
      const mode = String(params.mode || '').trim();
      if (!mode) {
        input.sendError(requestId, 'invalid_params', 'runtime.mode.set requires mode.');
        return;
      }
      const payload = await input.deps.setProductMode({
        mode,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'runtime.modeEscalation.get') {
      const payload = await input.deps.getModeEscalation({
        sessionId: targetSessionId,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'runtime.modeEscalation.resolve') {
      const requestIdParam = String(params.requestId || '').trim();
      const decision = String(params.decision || '').trim().toLowerCase();
      if (!requestIdParam || (decision !== 'approve' && decision !== 'reject')) {
        input.sendError(
          requestId,
          'invalid_params',
          'runtime.modeEscalation.resolve requires requestId and decision approve/reject.',
        );
        return;
      }
      const payload = await input.deps.resolveModeEscalation({
        requestId: requestIdParam,
        decision,
        scope: String(params.scope || '').trim() || null,
        requestedBy: String(params.requestedBy || input.deps.getUserId() || '').trim() || 'gateway-ws',
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'capability.list') {
      const payload = await input.deps.listCapabilities();
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'capability.enable') {
      const capabilityId = String(params.capabilityId || '').trim();
      if (!capabilityId) {
        input.sendError(requestId, 'invalid_params', 'capability.enable requires capabilityId.');
        return;
      }
      const payload = await input.deps.enableCapability({
        capabilityId,
        sessionId: targetSessionId,
        scope: String(params.scope || '').trim() || null,
        reason: String(params.reason || '').trim() || null,
        requestedBy: input.deps.getUserId(),
        sourceSurface: 'gateway-ws',
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'capability.disable') {
      const capabilityId = String(params.capabilityId || '').trim();
      if (!capabilityId) {
        input.sendError(requestId, 'invalid_params', 'capability.disable requires capabilityId.');
        return;
      }
      const payload = await input.deps.disableCapability({
        capabilityId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'command.exec') {
      const text = String(params.text || '').trim();
      if (!text.startsWith('/')) {
        input.sendError(requestId, 'invalid_params', 'command.exec requires text starting with a slash command.');
        return;
      }
      if (typeof input.deps.executeSurfaceCommand !== 'function') {
        input.sendError(requestId, 'command_unavailable', 'command.exec is not available on this control socket.');
        return;
      }
      const payload = await input.deps.executeSurfaceCommand({
        text,
        sessionId: targetSessionId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'canvas.document.read') {
      const sessionId = readCanvasSessionId(params);
      if (!sessionId) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.read requires a sessionId of at most 256 characters.');
        return;
      }
      if (typeof input.deps.readCanvasDocument !== 'function') {
        input.sendError(requestId, 'canvas_document_unavailable', 'canvas.document.read is not available on this control socket.');
        return;
      }
      const payload = await input.deps.readCanvasDocument({ sessionId });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'canvas.document.write') {
      const sessionId = readCanvasSessionId(params);
      const content = typeof params.content === 'string' ? params.content : '';
      if (params.language !== undefined && params.language !== null && typeof params.language !== 'string') {
        input.sendError(requestId, 'invalid_params', 'canvas.document.write language must be a string.');
        return;
      }
      const language = typeof params.language === 'string' && params.language.trim()
        ? params.language.trim().toLowerCase()
        : 'html';
      if (!sessionId) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.write requires a sessionId of at most 256 characters.');
        return;
      }
      if (language !== 'html') {
        input.sendError(requestId, 'invalid_params', 'canvas.document.write only accepts HTML language.');
        return;
      }
      if (content.trim().length === 0) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.write requires non-empty content.');
        return;
      }
      if (content.length > STUDIO_CANVAS_DOCUMENT_MAX_CHARS) {
        input.sendError(
          requestId,
          'invalid_params',
          `canvas.document.write content exceeds ${STUDIO_CANVAS_DOCUMENT_MAX_CHARS} characters.`,
        );
        return;
      }
      if (typeof input.deps.writeCanvasDocument !== 'function') {
        input.sendError(requestId, 'canvas_document_unavailable', 'canvas.document.write is not available on this control socket.');
        return;
      }
      const payload = await input.deps.writeCanvasDocument({ sessionId, content, language });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'canvas.document.generate') {
      const sessionId = readCanvasSessionId(params);
      if (!sessionId) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.generate requires a sessionId of at most 256 characters.');
        return;
      }
      const prompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';
      if (prompt.length === 0) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.generate requires a design brief.');
        return;
      }
      if (prompt.length > STUDIO_CANVAS_PROMPT_MAX_CHARS) {
        input.sendError(
          requestId,
          'invalid_params',
          `canvas.document.generate prompt exceeds ${STUDIO_CANVAS_PROMPT_MAX_CHARS} characters.`,
        );
        return;
      }
      if (params.model !== undefined && params.model !== null && typeof params.model !== 'string') {
        input.sendError(requestId, 'invalid_params', 'canvas.document.generate model must be a string.');
        return;
      }
      const model = typeof params.model === 'string' ? params.model.trim() : '';
      if (model.length > 256) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.generate model must be at most 256 characters.');
        return;
      }
      if (typeof input.deps.generateCanvasDocument !== 'function') {
        input.sendError(requestId, 'canvas_generation_unavailable', 'canvas.document.generate is not available on this control socket.');
        return;
      }
      const payload = await input.deps.generateCanvasDocument({
        sessionId,
        prompt,
        ...(model ? { model } : {}),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.export') {
      const format = String(params.format || '').trim();
      const title = String(params.title || '').trim();
      if (!format || !title) {
        input.sendError(requestId, 'invalid_params', 'design.export requires a format and a title.');
        return;
      }
      if (typeof input.deps.renderDesignExport !== 'function') {
        input.sendError(requestId, 'design_export_unavailable', 'design.export is not available on this control socket.');
        return;
      }
      const payload = await input.deps.renderDesignExport({
        format,
        title,
        author: typeof params.author === 'string' && params.author ? params.author : null,
        markdownText: typeof params.markdownText === 'string' && params.markdownText ? params.markdownText : null,
        snapshotDataUrl: typeof params.snapshotDataUrl === 'string' && params.snapshotDataUrl ? params.snapshotDataUrl : null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.formats') {
      if (typeof input.deps.listDesignExportFormats !== 'function') {
        input.sendError(requestId, 'design_formats_unavailable', 'design.formats is not available on this control socket.');
        return;
      }
      const payload = await input.deps.listDesignExportFormats();
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.connections') {
      if (typeof input.deps.listDesignConnections !== 'function') {
        input.sendError(requestId, 'design_connections_unavailable', 'design.connections is not available on this control socket.');
        return;
      }
      const payload = await input.deps.listDesignConnections();
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.connect') {
      const service = String(params.service || '').trim();
      const token = typeof params.token === 'string' ? params.token : '';
      if (!service || !token) {
        input.sendError(requestId, 'invalid_params', 'design.connect requires a service and a token.');
        return;
      }
      if (typeof input.deps.connectDesignExport !== 'function') {
        input.sendError(requestId, 'design_connect_unavailable', 'design.connect is not available on this control socket.');
        return;
      }
      const payload = await input.deps.connectDesignExport({ service, token });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.disconnect') {
      const service = String(params.service || '').trim();
      if (!service) {
        input.sendError(requestId, 'invalid_params', 'design.disconnect requires a service.');
        return;
      }
      if (typeof input.deps.disconnectDesignExport !== 'function') {
        input.sendError(requestId, 'design_connect_unavailable', 'design.disconnect is not available on this control socket.');
        return;
      }
      const payload = await input.deps.disconnectDesignExport({ service });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'selfmod.preview') {
      const mode = String(params.mode || '').trim().toLowerCase() === 'goal' ? 'goal' : 'file';
      const payload = await input.deps.previewSelfmod({
        mode,
        filePath: String(params.filePath || '').trim() || null,
        instruction: String(params.instruction || '').trim() || null,
        goal: String(params.goal || '').trim() || null,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'selfmod.apply') {
      const previewId = String(params.previewId || '').trim();
      if (!previewId) {
        input.sendError(requestId, 'invalid_params', 'selfmod.apply requires previewId.');
        return;
      }
      const payload = await input.deps.applySelfmod({
        previewId,
        sessionId: targetSessionId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'selfmod.rollback') {
      const changeId = String(params.changeId || '').trim();
      if (!changeId) {
        input.sendError(requestId, 'invalid_params', 'selfmod.rollback requires changeId.');
        return;
      }
      const payload = await input.deps.rollbackSelfmod({
        changeId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'gateway.runtime') {
      const payload = await buildRuntimeForSession(input.deps, targetSessionId);
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'chat.abort' || method === 'session.interrupt') {
      const payload = await input.deps.abortChat({
        sessionId: targetSessionId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'session.resume') {
      const resumeBridge = new DesktopSessionResumeCompactionService();
      const payload = await resumeBridge.resumeSession({
        sessionId: targetSessionId,
        profile: typeof params.profile === 'string' ? params.profile : null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'session.compact') {
      const resumeBridge = new DesktopSessionResumeCompactionService();
      const payload = await resumeBridge.compactSession({
        sessionId: targetSessionId,
        targetTokenBudget: Number(params.targetTokenBudget || params.budget) || undefined,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'prompt.submit') {
      const text = String(params.text || params.prompt || params.message || '').trim();
      const payload = await input.deps.processChatSend({
        ...params,
        message: text,
        text,
        sessionId: targetSessionId,
        platform: 'desktop',
      });
      const resultSessionId = String((payload as { sessionId?: string }).sessionId || '').trim() || targetSessionId;
      if (resultSessionId && resultSessionId !== input.state.sessionId) {
        await input.activateSession(resultSessionId, 'state');
      }
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'agent.steer' || method === 'session.steer') {
      await handleSessionSteerRequest({
        requestId,
        params,
        targetSessionId,
        deps: input.deps,
        sendResponse: input.sendResponse,
        sendError: input.sendError,
        sendEvent: input.sendEvent,
      });
      return;
    }

    if (method === 'approval.respond') {
      const choice = String(params.choice || params.decision || 'once').trim().toLowerCase();
      const isApproval = choice !== 'reject';
      const requestIdParam = String(params.request_id || params.requestId || '').trim();
      const payload = await input.deps.resolveApproval({
        approvalId: requestIdParam,
        decision: isApproval ? 'approve' : 'reject',
        sessionId: targetSessionId,
        scope: choice,
        approvalCode: null,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'config.set') {
      const key = String(params.key || '').trim();
      const value = params.value;
      const configBridge = new DesktopConfigBridgeService();
      const parts = key.split('.');
      const patch: Record<string, unknown> = {};
      let cur: Record<string, unknown> = patch;
      for (let i = 0; i < parts.length - 1; i++) {
        const sub: Record<string, unknown> = {};
        cur[parts[i]] = sub;
        cur = sub;
      }
      cur[parts[parts.length - 1]] = value;
      configBridge.saveConfig(patch);
      input.sendResponse(requestId, { ok: true, key, value });
      return;
    }

    if (method === 'agents.list') {
      const directory = resolveGatewayAgentDirectory();
      input.sendResponse(requestId, { agents: await directory.list() });
      return;
    }

    if (method === 'agents.create') {
      const directory = resolveGatewayAgentDirectory();
      const record = await directory.create({
        name: String(params.name || ''),
        modelProfile: typeof params.modelProfile === 'string' ? params.modelProfile : null,
        role: typeof params.role === 'string' ? params.role : null,
        isolationMode: typeof params.isolationMode === 'string' ? params.isolationMode : null,
      });
      input.sendResponse(requestId, record);
      return;
    }

    if (method === 'agents.update') {
      const directory = resolveGatewayAgentDirectory();
      const record = await directory.update({
        agentId: String(params.agentId || params.id || ''),
        name: typeof params.name === 'string' ? params.name : undefined,
        modelProfile: typeof params.modelProfile === 'string' ? params.modelProfile : undefined,
        role: typeof params.role === 'string' ? params.role : undefined,
        mayAddress: Array.isArray(params.mayAddress) ? params.mayAddress.map((v) => String(v)) : undefined,
        posture:
          params.posture && typeof params.posture === 'object' && !Array.isArray(params.posture)
            ? (params.posture as Record<string, number>)
            : undefined,
      });
      if (!record) {
        input.sendError(
          requestId,
          'invalid_params',
          `Unknown agent: ${String(params.agentId || params.id || '(empty)').trim()}`,
        );
        return;
      }
      input.sendResponse(requestId, record);
      return;
    }

    if (method === 'agents.get') {
      const directory = resolveGatewayAgentDirectory();
      const agentId = String(params.agentId || params.id || '');
      const record = await directory.get(agentId);
      if (!record) {
        input.sendError(
          requestId,
          'not_found',
          `Unknown agent: ${agentId.trim() || '(empty)'}`,
        );
        return;
      }
      input.sendResponse(requestId, record);
      return;
    }

    if (method === 'agents.delete') {
      const directory = resolveGatewayAgentDirectory();
      const agentId = String(params.agentId || params.id || '');
      const deleted = await directory.delete(agentId);
      if (!deleted) {
        input.sendError(
          requestId,
          'not_found',
          `Unknown agent: ${agentId.trim() || '(empty)'}`,
        );
        return;
      }
      input.sendResponse(requestId, { ok: true, agentId });
      return;
    }

    if (method === 'sessions.groups.list') {
      const catalog = resolveGatewaySessionGroupCatalog();
      input.sendResponse(requestId, { groups: catalog.list() });
      return;
    }

    if (method === 'sessions.groups.create') {
      const catalog = resolveGatewaySessionGroupCatalog();
      try {
        const record = catalog.create({
          name: String(params.name || ''),
          sessionIds: Array.isArray(params.sessionIds)
            ? params.sessionIds.map((value: unknown) => String(value || ''))
            : [],
          leaderSessionId: typeof params.leaderSessionId === 'string' ? params.leaderSessionId : null,
          routing: readRoutingPolicy(params.routing),
          members: readRoomMembers(params.members),
        });
        input.sendResponse(requestId, record);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'invalid_params',
          error instanceof Error ? error.message : 'Failed to create the session group.',
        );
      }
      return;
    }

    if (method === 'sessions.groups.update') {
      const catalog = resolveGatewaySessionGroupCatalog();
      try {
        const record = catalog.update(String(params.groupId || params.id || ''), {
          name: typeof params.name === 'string' ? params.name : undefined,
          sessionIds: Array.isArray(params.sessionIds)
            ? params.sessionIds.map((value: unknown) => String(value || ''))
            : undefined,
          leaderSessionId: readOptionalSessionId(params.leaderSessionId, 'leaderSessionId'),
          routing: readRoutingPolicy(params.routing),
          members: readRoomMembers(params.members),
        });
        if (!record) {
          input.sendError(
            requestId,
            'invalid_params',
            `Unknown session group: ${String(params.groupId || params.id || '(empty)').trim()}`,
          );
          return;
        }
        input.sendResponse(requestId, record);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'invalid_params',
          error instanceof Error ? error.message : 'Failed to update the session group.',
        );
      }
      return;
    }

    if (method === 'sessions.groups.delete') {
      const catalog = resolveGatewaySessionGroupCatalog();
      const groupId = String(params.groupId || params.id || '');
      const deleted = catalog.delete(groupId);
      if (!deleted) {
        input.sendError(
          requestId,
          'invalid_params',
          `Unknown session group: ${groupId.trim() || '(empty)'}`,
        );
        return;
      }
      // The room's conversation dies with the room: a transcript that outlives
      // its room is a leak, not a history.
      resolveGatewayRoomTranscriptService().remove(groupId);
      input.sendResponse(requestId, { ok: true, groupId });
      return;
    }

    if (method === 'room.history') {
      try {
        const page = resolveGatewayRoomTranscriptService().read(String(params.groupId || params.id || ''), {
          limit: typeof params.limit === 'number' ? params.limit : undefined,
          before: typeof params.before === 'string' ? params.before : null,
        });
        input.sendResponse(requestId, page);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'invalid_params',
          error instanceof Error ? error.message : 'Failed to read the room history.',
        );
      }
      return;
    }

    if (method === 'room.send') {
      try {
        const opsHandler = input.deps.opsControl ?? resolveDefaultOpsControlHandler(input.sendEvent);
        const dispatchParams = enrichDispatchParamsWithUploads(params, opsHandler);
        const clientId = typeof params.clientId === 'string' && params.clientId.trim()
          ? (params.clientId.trim() as ClientId)
          : null;
        const runRoomSend = () => handleRoomSend({
          params: dispatchParams,
          catalog: resolveGatewaySessionGroupCatalog(),
          transcript: resolveGatewayRoomTranscriptService(),
          processChatSend: input.deps.processChatSend,
          subscribeRealtime: input.deps.subscribeRealtime,
          contentRouter: roomContentRouter,
          handoffService: roomHandoffService,
          getAgentMayAddress: async (sessionId: string) => {
            const agent = await resolveGatewayAgentDirectory().get(sessionId);
            return agent?.mayAddress ?? [];
          },
          sendEvent: input.sendEvent,
          routing: input.deps.roomRouting,
        });
        if (clientId) {
          const authCtx = resolveConversationAuthContext(input.deps);
          const svc = resolveConversationService(input.deps);
          const outcome = await svc.executeIdempotent(
            authCtx,
            {
              clientId,
              fingerprint: JSON.stringify({
                method: 'room.send',
                groupId: String(params.groupId ?? params.id ?? '').trim(),
                message: params.message ?? params.text ?? params.content ?? params.prompt ?? '',
                attachments: attachmentFingerprint(params.attachments),
              }),
            },
            runRoomSend,
          );
          input.sendResponse(requestId, outcome.result);
          return;
        }
        const outcome = await runRoomSend();
        input.sendResponse(requestId, outcome);
      } catch (error: unknown) {
        const code = error instanceof GatewayRoomSendError || error instanceof GatewayConversationError
          ? error.code
          : 'request_failed';
        input.sendError(
          requestId,
          code,
          error instanceof Error ? error.message : 'Failed to route the room message.',
        );
      }
      return;
    }

    if (method === 'room.manage') {
      try {
        const op = String(params.op || '').trim() as
          | 'create'
          | 'invite'
          | 'set_leader'
          | 'set_policy'
          | 'send';
        if (!op) {
          input.sendError(requestId, 'invalid_params', 'room.manage requires op.');
          return;
        }
        const groupId = String(params.groupId || params.id || '');
        if (!groupId && op !== 'create') {
          input.sendError(requestId, 'invalid_params', 'room.manage requires groupId (except for create).');
          return;
        }
        const actorSessionId = String(params.sessionId || input.state.sessionId || '');
        if (!actorSessionId) {
          input.sendError(requestId, 'invalid_params', 'room.manage requires sessionId.');
          return;
        }

        const rawResult = await roomGroupManageTool.execute({
          op,
          groupId,
          params: params as Record<string, unknown>,
          actorSessionId,
        });
        input.sendResponse(requestId, JSON.parse(rawResult) as Record<string, unknown>);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'request_failed',
          error instanceof Error ? error.message : 'Failed to execute room.manage operation.',
        );
      }
      return;
    }

    if (
      method.startsWith('conversation.')
      || method.startsWith('category.')
      || method.startsWith('permission.')
      || method.startsWith('space.')
      || method.startsWith('transport.')
      || method.startsWith('invite.')
      || method.startsWith('message.')
      || method.startsWith('thread.')
      || method.startsWith('pin.')
      || method.startsWith('follow.')
      || method.startsWith('mention.')
      || method.startsWith('reaction.')
      || method.startsWith('decision.')
    ) {
      const handled = await handleConversationRpc({
        method,
        params,
        requestId,
        deps: input.deps,
        sendResponse: input.sendResponse,
        sendError: input.sendError,
        sendEvent: input.sendEvent,
      });
      if (handled) return;
    }

    if (method === 'cron.manage') {
      const payload = await handleCronManage(params, {
        getUserId: () => input.deps.getUserId() || 'gateway:operator',
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (isPersonasMethod(method)) {
      const payload = await handlePersonasMethod(method, params, {
        personas: input.deps.getPersonasService?.() ?? null,
        forge: input.deps.getForgeService?.() ?? null,
      });
      if (payload.success === false) {
        const code = String(payload.code || 'request_failed');
        const message = String(payload.error || 'Personas request failed.');
        input.sendError(requestId, code, message);
        return;
      }
      input.sendResponse(requestId, payload);
      return;
    }

    // -------------------------------------------------------------------------
    // screen.* — Bot Screen (native desktop parity)
    // -------------------------------------------------------------------------

    if (method === 'screen.status') {
      const sessionId = String(params.sessionId || 'default_tenant').trim();
      const screenService = input.deps.getScreenService?.();
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      const status = screenService.status(sessionId);
      input.sendResponse(requestId, status);
      return;
    }

    if (method === 'screen.observe') {
      const sessionId = String(params.sessionId || 'default_tenant').trim();
      const viewerId = String(params.viewerId || `viewer-${Date.now()}`).trim();
      const screenService = input.deps.getScreenService?.();
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      const ticket = screenService.mintTicket(viewerId, sessionId);
      input.sendResponse(requestId, { ticket: ticket.ticket, viewerId });
      return;
    }

    if (method === 'screen.thumbnail') {
      const sessionId = String(params.sessionId || 'default_tenant').trim();
      const viewerId = String(params.viewerId || '').trim();
      const screenService = input.deps.getScreenService?.();
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      if (!viewerId) {
        input.sendError(requestId, 'invalid_params', 'screen.thumbnail requires viewerId.');
        return;
      }
      const result = await screenService.thumbnail(viewerId, sessionId);
      input.sendResponse(requestId, result);
      return;
    }

    if (method === 'screen.lease.acquire') {
      const viewerId = String(params.viewerId || '').trim();
      const reason = params.reason ? String(params.reason) : undefined;
      const screenService = input.deps.getScreenService?.();
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      if (!viewerId) {
        input.sendError(requestId, 'invalid_params', 'screen.lease.acquire requires viewerId.');
        return;
      }
      const result = screenService.acquireHumanControl(viewerId, reason);
      input.sendResponse(requestId, result);
      return;
    }

    if (method === 'screen.lease.release') {
      const viewerId = String(params.viewerId || '').trim();
      const force = params.force === true;
      const screenService = input.deps.getScreenService?.();
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      if (!viewerId) {
        input.sendError(requestId, 'invalid_params', 'screen.lease.release requires viewerId.');
        return;
      }
      const result = screenService.releaseHumanControl(viewerId, force);
      input.sendResponse(requestId, result);
      return;
    }

    if (method.startsWith('mcp.')) {
      const mcpHandler = input.deps.mcpControl ?? resolveDefaultMcpControlHandler(input.sendEvent);
      const outcome = await mcpHandler.handle(method, params);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    if (method.startsWith('oauth.') || method === 'models.auth.status') {
      const oauthHandler = input.deps.oauthControl ?? resolveDefaultOAuthControlHandler(input.sendEvent);
      const outcome = await oauthHandler.handle(method, params);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    if (method.startsWith('upload.') || method.startsWith('mail.') || method.startsWith('voice.')) {
      const opsHandler = input.deps.opsControl ?? resolveDefaultOpsControlHandler(input.sendEvent);
      const outcome = await opsHandler.handle(method, params);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    if (
      method === 'session.rewind'
      || method === 'sessions.rewind'
      || method === 'session.fork'
      || method === 'sessions.fork'
      || method.startsWith('session.branches.')
      || method.startsWith('sessions.branches.')
      || method.startsWith('board.')
      || method.startsWith('device.pair.')
      || method.startsWith('device.token.')
      || method.startsWith('update.')
      || method.startsWith('meeting.')
    ) {
      if (
        method === 'session.rewind'
        || method === 'sessions.rewind'
        || method === 'session.fork'
        || method === 'sessions.fork'
        || method.startsWith('session.branches.')
        || method.startsWith('sessions.branches.')
      ) {
        const sessionToSync = String(params.sessionKey ?? params.sessionId ?? input.state.sessionId ?? '').trim();
        if (sessionToSync) {
          input.deps.syncCockpitTranscript?.(sessionToSync);
        }
      }
      const cockpitHandler = input.deps.cockpitControl ?? resolveDefaultCockpitControlHandler(input.sendEvent);
      const cockpitCaller = callerContext
        ? {
            deviceId: callerContext.deviceId ?? undefined,
            role: callerContext.role,
            scopes: [...callerContext.scopes],
            isDeviceTokenAuth: callerContext.isDeviceTokenAuth,
          }
        : input.deps.cockpitControlCaller;
      const outcome = await cockpitHandler.handle(method, params, cockpitCaller);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    if (method.startsWith('codex.')) {
      const codexHandler = input.deps.codexControl ?? (await resolveDefaultCodexControlHandler(input.sendEvent));
      if (!codexHandler) {
        input.sendError(requestId, 'codex_unavailable', 'Codex control handler is not available on this gateway.');
        return;
      }
      const outcome = await codexHandler.handle(method, params);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    input.sendError(
      requestId,
      'unknown_method',
      `Method ${method || '(vazio)'} does not exist in this gateway yet.`,
    );
  } catch (error: unknown) {
    const err = asErrorLike(error);
    if (isStorageError(error)) {
      input.sendError(
        requestId,
        'request_failed',
        'The gateway could not complete the request.',
      );
      return;
    }
    const message = error instanceof Error ? err.message : 'Failed to run o metodo do gateway.';
    input.sendError(
      requestId,
      'request_failed',
      message,
    );
  }
}

let defaultMcpControlHandler: GatewayMcpControlHandler | null = null;
let defaultOAuthControlHandler: GatewayOAuthControlHandler | null = null;
let defaultOpsControlHandler: GatewayOpsControlHandler | null = null;
let defaultCockpitControlHandler: GatewayCockpitControlHandler | null = null;
let defaultCodexControlHandler: GatewayCodexControlHandlerLike | null = null;
const CODEX_CONTROL_MODULE_PATH = './controlSocketCodexManage.js';

function resolveDefaultMcpControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): GatewayMcpControlHandler {
  if (!defaultMcpControlHandler) {
    defaultMcpControlHandler = new GatewayMcpControlHandler({ sendEvent });
  }
  return defaultMcpControlHandler;
}

function resolveDefaultOAuthControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): GatewayOAuthControlHandler {
  if (!defaultOAuthControlHandler) {
    defaultOAuthControlHandler = new GatewayOAuthControlHandler({ sendEvent });
  }
  return defaultOAuthControlHandler;
}

function resolveDefaultOpsControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): GatewayOpsControlHandler {
  if (!defaultOpsControlHandler) {
    defaultOpsControlHandler = new GatewayOpsControlHandler({ sendEvent });
  }
  return defaultOpsControlHandler;
}

function resolveDefaultCockpitControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): GatewayCockpitControlHandler {
  if (!defaultCockpitControlHandler) {
    defaultCockpitControlHandler = new GatewayCockpitControlHandler({ sendEvent });
  }
  return defaultCockpitControlHandler;
}

async function resolveDefaultCodexControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): Promise<GatewayCodexControlHandlerLike | null> {
  if (defaultCodexControlHandler) {
    return defaultCodexControlHandler;
  }
  try {
    const loaded = (await import(CODEX_CONTROL_MODULE_PATH)) as {
      GatewayCodexControlHandler?: new (deps?: {
        sendEvent?: (type: string, payload: unknown) => void;
      }) => GatewayCodexControlHandlerLike;
    };
    if (typeof loaded.GatewayCodexControlHandler !== 'function') {
      return null;
    }
    defaultCodexControlHandler = new loaded.GatewayCodexControlHandler({ sendEvent });
    return defaultCodexControlHandler;
  } catch {
    return null;
  }
}

function attachmentFingerprint(rawAttachments: unknown): unknown[] {
  if (!Array.isArray(rawAttachments)) return [];
  return rawAttachments.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const item = raw as Record<string, unknown>;
    const receipt =
      item.uploadReceipt && typeof item.uploadReceipt === 'object' && !Array.isArray(item.uploadReceipt)
        ? (item.uploadReceipt as Record<string, unknown>)
        : null;
    return [
      String(item.name ?? ''),
      String(item.uploadId ?? receipt?.uploadId ?? ''),
      String(receipt?.sha256 ?? ''),
    ];
  });
}

function enrichDispatchParamsWithUploads(
  params: Record<string, unknown>,
  opsHandler: GatewayOpsControlHandler,
): Record<string, unknown> {
  if (!Array.isArray(params.attachments) || params.attachments.length === 0) {
    return params;
  }
  const resolvedAttachments = opsHandler.resolveChatAttachments(params.attachments);
  return {
    ...params,
    attachments: resolvedAttachments,
  };
}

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

let defaultGatewayConversationStore: SqliteGatewayConversationStore | null = null;
let defaultGatewayConversationService: GatewayConversationService | null = null;
let defaultGatewayThreadService: GatewayThreadPinFollowService | null = null;
const defaultGatewayRealtimeServices = new WeakMap<
  GatewayConversationService,
  GatewayConversationRealtimeService
>();
const defaultGatewayApprovalServices = new WeakMap<
  GatewayConversationService,
  { service: GatewayConversationApprovalService; depsRef: { current: GatewayControlSocketDeps } }
>();

function resolveConversationStore(): SqliteGatewayConversationStore {
  if (!defaultGatewayConversationStore) {
    const dbPath = envEntry('ZAVORTH_GATEWAY_CONVERSATIONS_DB')?.trim()
      || path.join(process.cwd(), 'data', 'runtime', 'gateway-conversations.sqlite');
    defaultGatewayConversationStore = new SqliteGatewayConversationStore(dbPath);
  }
  return defaultGatewayConversationStore;
}

function resolveConversationService(deps: GatewayControlSocketDeps): GatewayConversationService {
  if (deps.conversationService) return deps.conversationService;
  if (!defaultGatewayConversationService) {
    defaultGatewayConversationService = new GatewayConversationService({
      store: resolveConversationStore(),
    });
  }
  return defaultGatewayConversationService;
}

function resolveRealtimeService(deps: GatewayControlSocketDeps): GatewayConversationRealtimeService {
  if (deps.realtimeService) return deps.realtimeService;
  const conversationService = resolveConversationService(deps);
  const existing = defaultGatewayRealtimeServices.get(conversationService);
  if (existing) return existing;
  const realtime = new GatewayConversationRealtimeService(conversationService, {
    persistence: conversationService.store,
  });
  defaultGatewayRealtimeServices.set(conversationService, realtime);
  return realtime;
}

function publishConversationSendReceipt(
  deps: GatewayControlSocketDeps,
  ctx: ConversationAuthContext,
  input: {
    readonly conversationId: ConversationId;
    readonly threadId: string | null;
    readonly receipt: ConversationSendReceipt;
  },
): void {
  if (input.receipt.replayed) return;
  const result = input.receipt.result;
  const record = result && typeof result === 'object'
    ? (result as Record<string, unknown>)
    : {};
  // A delivery that reports failure must never surface a ghost message.
  if (record.ok === false) return;
  const messageId = typeof record.messageId === 'string' ? record.messageId.trim() : '';
  // Publication is only truthful when delivery reports the persisted message id;
  // never invent an id for the realtime event.
  if (!messageId) return;
  resolveRealtimeService(deps).recordMessageCreated({
    id: messageId as MessageId,
    orgId: ctx.orgId,
    conversationId: input.conversationId,
    threadId: input.threadId ? (input.threadId as MessageId) : null,
    authorType: 'person',
    authorId: ctx.userId,
    createdAt: Date.now(),
  });
}

function resolveThreadService(deps: GatewayControlSocketDeps): GatewayThreadPinFollowService {
  if (deps.threadService) return deps.threadService;
  if (!defaultGatewayThreadService) {
    defaultGatewayThreadService = new GatewayThreadPinFollowService(
      resolveConversationService(deps),
      resolveRealtimeService(deps),
      () => Date.now(),
      resolveConversationStore(),
    );
  }
  return defaultGatewayThreadService;
}

function resolveApprovalService(deps: GatewayControlSocketDeps): GatewayConversationApprovalService {
  if (deps.conversationApprovalService) return deps.conversationApprovalService;
  const conversationService = resolveConversationService(deps);
  const existing = defaultGatewayApprovalServices.get(conversationService);
  if (existing) {
    existing.depsRef.current = deps;
    return existing.service;
  }
  const depsRef = { current: deps };
  const service = new GatewayConversationApprovalService(
    conversationService,
    resolveRealtimeService(deps),
    {
      actionExecutor: {
        execute: (record, context) =>
          executeApprovedConversationActionWithDeps(depsRef.current, record, context),
      },
    },
  );
  defaultGatewayApprovalServices.set(conversationService, { service, depsRef });
  return service;
}

function resolveConversationAuthContext(deps: GatewayControlSocketDeps): ConversationAuthContext {
  if (deps.getAuthContext) {
    return deps.getAuthContext();
  }
  const authenticatedUserId = deps.getUserId()?.trim();
  if (deps.localOwnerMode === true && !authenticatedUserId) {
    return {
      userId: 'user-local' as UserId,
      orgId: 'org-personal' as OrgId,
      orgRole: 'owner',
      roles: [],
    };
  }
  if (!authenticatedUserId) {
    throw new GatewayConversationError(
      'forbidden',
      'Authenticated host context is required for multi-tenant conversation operations.',
    );
  }
  return {
    userId: authenticatedUserId as UserId,
    orgId: 'org-personal' as OrgId,
    orgRole: 'member',
    roles: [],
  };
}

interface ConversationMemberInput {
  readonly memberType: ConversationMemberType;
  readonly memberId: string;
  readonly role?: ConversationMemberRole;
  readonly autoReply?: boolean;
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new GatewayConversationError('invalid_params', `${field} must be a boolean.`);
  }
  return value;
}

function parseConversationMember(value: unknown): ConversationMemberInput {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const memberId = String(record.memberId ?? '').trim();
  if (!memberId) {
    throw new GatewayConversationError('invalid_params', 'memberId must not be empty.');
  }
  const memberType = requireConversationMemberType(record.memberType);
  const role = record.role === undefined ? undefined : requireConversationMemberRole(record.role);
  const autoReply = record.autoReply === undefined
    ? undefined
    : requireBoolean(record.autoReply, 'autoReply');
  if (memberType !== 'agent' && autoReply !== undefined) {
    throw new GatewayConversationError('invalid_params', 'autoReply is only valid for agent members.');
  }
  return {
    memberType,
    memberId,
    ...(role !== undefined ? { role } : {}),
    ...(autoReply !== undefined ? { autoReply } : {}),
  };
}

function parseConversationMembers(value: unknown): readonly ConversationMemberInput[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new GatewayConversationError('invalid_params', 'members must be an array.');
  }
  return value.map(parseConversationMember);
}

function toChannelReads(read: ChannelReadState): {
  readonly orgId: OrgId;
  readonly channelId: ConversationId;
  readonly userId: UserId;
  readonly lastReadMessageId: MessageId | null;
  readonly lastReadAt: number;
  readonly muted: boolean;
  readonly updatedAt: number;
} {
  return {
    orgId: read.orgId,
    channelId: read.conversationId,
    userId: read.userId,
    lastReadMessageId: read.lastReadMessageId,
    lastReadAt: read.lastReadAt,
    muted: read.muted,
    updatedAt: read.updatedAt,
  };
}

function toThreadReads(read: ThreadReadState): {
  readonly orgId: OrgId;
  readonly channelId: ConversationId;
  readonly threadId: MessageId;
  readonly userId: UserId;
  readonly lastReadMessageId: MessageId | null;
  readonly lastReadAt: number;
  readonly updatedAt: number;
} {
  return {
    orgId: read.orgId,
    channelId: read.conversationId,
    threadId: read.threadId,
    userId: read.userId,
    lastReadMessageId: read.lastReadMessageId,
    lastReadAt: read.lastReadAt,
    updatedAt: read.updatedAt,
  };
}

async function handleConversationRpc(input: {
  method: string;
  params: Record<string, unknown>;
  requestId: string | null;
  deps: GatewayControlSocketDeps;
  sendResponse: GatewayControlSocketSendResponse;
  sendError: GatewayControlSocketSendError;
  sendEvent?: (type: string, payload: unknown) => void;
}): Promise<boolean> {
  const { method, params, requestId, deps } = input;

  try {
    const service = resolveConversationService(deps);
    const baseCtx = resolveConversationAuthContext(deps);
    const requestedSpaceId = typeof params.spaceId === 'string' && params.spaceId.trim()
      ? (params.spaceId.trim() as OrgId)
      : null;
    const channelIdForOrg = typeof params.conversationId === 'string' && params.conversationId.trim()
      ? (params.conversationId.trim() as ConversationId)
      : null;
    const resolvedChannelOrg =
      !requestedSpaceId && channelIdForOrg && service.store.findChannelOrgId
        ? service.store.findChannelOrgId(channelIdForOrg)
        : null;
    const candidateOrgId = requestedSpaceId ?? resolvedChannelOrg;
    let effectiveOrgId: OrgId = baseCtx.orgId;
    if (candidateOrgId && candidateOrgId !== baseCtx.orgId) {
      const targetSpace = service.store.getSpace?.(candidateOrgId);
      const isSpaceCreator = targetSpace?.createdByUserId === baseCtx.userId;
      const isSpaceMember =
        Boolean(targetSpace) &&
        (service.store.listSpaceMembers?.(candidateOrgId) ?? []).some(
          (member) => member.memberType === 'person' && member.memberId === baseCtx.userId,
        );
      if (isSpaceCreator || isSpaceMember) {
        effectiveOrgId = candidateOrgId;
      }
    }
    const ctx = effectiveOrgId !== baseCtx.orgId ? { ...baseCtx, orgId: effectiveOrgId } : baseCtx;
    if (method === 'conversation.list') {
      input.sendResponse(requestId, { conversations: service.listConversations(ctx) });
      return true;
    }
    if (method === 'conversation.realtime.state') {
      input.sendResponse(requestId, resolveRealtimeService(deps).getState(ctx));
      return true;
    }
    if (method === 'conversation.read') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const muted = parseOptionalBoolean(params.muted, 'muted');
      const read = resolveRealtimeService(deps).markChannelRead(ctx, {
        conversationId: id,
        lastReadMessageId: parseOptionalMessageId(params.lastReadMessageId, 'lastReadMessageId'),
        lastReadAt: parseOptionalTimestamp(params.lastReadAt, Date.now(), 'lastReadAt'),
        ...(muted !== undefined ? { muted } : {}),
      });
      input.sendResponse(requestId, { read: toChannelReads(read) });
      return true;
    }
    if (method === 'conversation.thread.read') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const read = resolveRealtimeService(deps).markThreadRead(ctx, {
        conversationId: id,
        threadId: requireMessageId(params.threadId, 'threadId'),
        lastReadMessageId: parseOptionalMessageId(params.lastReadMessageId, 'lastReadMessageId'),
        lastReadAt: parseOptionalTimestamp(params.lastReadAt, Date.now(), 'lastReadAt'),
      });
      input.sendResponse(requestId, { read: toThreadReads(read) });
      return true;
    }
    if (method === 'conversation.presence.set') {
      const presence = resolveRealtimeService(deps).setPersonPresence(
        ctx,
        requirePresenceStatus(params.status),
      );
      input.sendResponse(requestId, { presence });
      return true;
    }
    if (method === 'conversation.typing.set') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const event = resolveRealtimeService(deps).setTyping(ctx, {
        conversationId: id,
        active: Boolean(params.active),
        threadId: parseOptionalMessageId(params.threadId, 'threadId'),
      });
      input.sendResponse(requestId, { event });
      return true;
    }
    if (method === 'conversation.get') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, {
        conversation: service.getConversation(ctx, id),
        members: service.listMembers(ctx, id),
      });
      return true;
    }
    if (method === 'category.list') {
      input.sendResponse(requestId, { categories: service.listCategories(ctx) });
      return true;
    }
    if (method === 'category.create') {
      const category = service.createCategory(ctx, {
        ...(typeof params.id === 'string' && params.id.trim() ? { id: params.id.trim() } : {}),
        name: String(params.name ?? ''),
        ...(typeof params.icon === 'string' || params.icon === null ? { icon: params.icon as string | null } : {}),
        ...(typeof params.color === 'string' || params.color === null ? { color: params.color as string | null } : {}),
        ...(typeof params.position === 'number' ? { position: params.position } : {}),
        ...(typeof params.defaultVisibility === 'string'
          ? { defaultVisibility: requireChannelVisibility(params.defaultVisibility) }
          : {}),
        ...(Array.isArray(params.defaultAudienceRoleIds)
          ? { defaultAudienceRoleIds: params.defaultAudienceRoleIds.map((r) => String(r)) }
          : {}),
        ...(typeof params.collapsedDefault === 'boolean' ? { collapsedDefault: params.collapsedDefault } : {}),
      });
      input.sendResponse(requestId, { category });
      return true;
    }
    if (method === 'category.update') {
      const categoryId = String(params.categoryId ?? '').trim();
      if (!categoryId) {
        input.sendError(requestId, 'invalid_params', 'categoryId is required');
        return true;
      }
      const category = service.updateCategory(ctx, categoryId, {
        ...(typeof params.name === 'string' ? { name: params.name } : {}),
        ...(typeof params.icon === 'string' || params.icon === null ? { icon: params.icon as string | null } : {}),
        ...(typeof params.color === 'string' || params.color === null ? { color: params.color as string | null } : {}),
        ...(typeof params.position === 'number' ? { position: params.position } : {}),
        ...(typeof params.defaultVisibility === 'string'
          ? { defaultVisibility: requireChannelVisibility(params.defaultVisibility) }
          : {}),
        ...(Array.isArray(params.defaultAudienceRoleIds)
          ? { defaultAudienceRoleIds: params.defaultAudienceRoleIds.map((r) => String(r)) }
          : {}),
        ...(typeof params.collapsedDefault === 'boolean' ? { collapsedDefault: params.collapsedDefault } : {}),
      });
      input.sendResponse(requestId, { category });
      return true;
    }
    if (method === 'category.delete') {
      const categoryId = String(params.categoryId ?? '').trim();
      if (!categoryId) {
        input.sendError(requestId, 'invalid_params', 'categoryId is required');
        return true;
      }
      const ok = service.deleteCategory(ctx, categoryId);
      input.sendResponse(requestId, { ok, categoryId });
      return true;
    }
    if (method === 'permission.list') {
      const scopeType = params.scopeType === 'category' ? 'category' : 'channel';
      const scopeId = String(params.scopeId ?? '').trim();
      if (!scopeId) {
        input.sendError(requestId, 'invalid_params', 'scopeId is required');
        return true;
      }
      input.sendResponse(requestId, { overrides: service.listPermissionOverrides(ctx, scopeType, scopeId) });
      return true;
    }
    if (method === 'permission.set') {
      const scopeType = params.scopeType === 'category' ? 'category' : 'channel';
      const targetType = params.targetType === 'role' || params.targetType === 'agent' ? params.targetType : 'member';
      const override = service.setPermissionOverride(ctx, {
        scopeType,
        scopeId: String(params.scopeId ?? ''),
        targetType,
        targetId: String(params.targetId ?? ''),
        allow: Array.isArray(params.allow) ? params.allow.map((f) => String(f) as import('../../../../packages/gateway-client-core/src/protocol.js').PermissionFlag) : [],
        deny: Array.isArray(params.deny) ? params.deny.map((f) => String(f) as import('../../../../packages/gateway-client-core/src/protocol.js').PermissionFlag) : [],
      });
      input.sendResponse(requestId, { override });
      return true;
    }
    if (method === 'permission.delete') {
      const scopeType = params.scopeType === 'category' ? 'category' : 'channel';
      const targetType = params.targetType === 'role' || params.targetType === 'agent' ? params.targetType : 'member';
      const ok = service.deletePermissionOverride(
        ctx,
        scopeType,
        String(params.scopeId ?? ''),
        targetType,
        String(params.targetId ?? ''),
      );
      input.sendResponse(requestId, { ok });
      return true;
    }
    if (method === 'space.list') {
      input.sendResponse(requestId, { spaces: service.listSpaces(baseCtx) });
      return true;
    }
    if (method === 'space.create') {
      const space = service.createSpace(baseCtx, {
        ...(typeof params.id === 'string' && params.id.trim() ? { id: params.id.trim() } : {}),
        name: String(params.name ?? ''),
        ...(typeof params.description === 'string' || params.description === null ? { description: params.description as string | null } : {}),
        ...(typeof params.icon === 'string' || params.icon === null ? { icon: params.icon as string | null } : {}),
        ...(typeof params.color === 'string' || params.color === null ? { color: params.color as string | null } : {}),
        ...(typeof params.allowExternalZavorthPeers === 'boolean'
          ? { allowExternalZavorthPeers: params.allowExternalZavorthPeers }
          : {}),
        ...(typeof params.transportAdapter === 'string' || params.transportAdapter === null
          ? {
              transportAdapter: params.transportAdapter as
                | import('../../../../packages/gateway-client-core/src/protocol.js').HostTransportAdapterKind
                | null,
            }
          : {}),
        ...(typeof params.hostEndpoint === 'string' || params.hostEndpoint === null
          ? { hostEndpoint: params.hostEndpoint as string | null }
          : {}),
      });
      input.sendResponse(requestId, { space });
      return true;
    }
    if (method === 'transport.endpoints.list') {
      input.sendResponse(requestId, {
        endpoints: service.listTransportEndpoints(ctx, {
          ...(typeof params.spaceId === 'string' ? { spaceId: params.spaceId } : {}),
          ...(typeof params.customEndpoint === 'string' || params.customEndpoint === null
            ? { customEndpoint: params.customEndpoint as string | null }
            : {}),
        }),
      });
      return true;
    }
    if (method === 'space.update') {
      const spaceId = String(params.spaceId ?? '').trim();
      if (!spaceId) {
        input.sendError(requestId, 'invalid_params', 'spaceId is required');
        return true;
      }
      const space = service.updateSpace(baseCtx, spaceId, {
        ...(typeof params.name === 'string' ? { name: params.name } : {}),
        ...(typeof params.description === 'string' || params.description === null ? { description: params.description as string | null } : {}),
        ...(typeof params.icon === 'string' || params.icon === null ? { icon: params.icon as string | null } : {}),
        ...(typeof params.color === 'string' || params.color === null ? { color: params.color as string | null } : {}),
        ...(typeof params.allowExternalZavorthPeers === 'boolean'
          ? { allowExternalZavorthPeers: params.allowExternalZavorthPeers }
          : {}),
        ...(typeof params.transportAdapter === 'string' || params.transportAdapter === null
          ? {
              transportAdapter: params.transportAdapter as
                | import('../../../../packages/gateway-client-core/src/protocol.js').HostTransportAdapterKind
                | null,
            }
          : {}),
        ...(typeof params.hostEndpoint === 'string' || params.hostEndpoint === null
          ? { hostEndpoint: params.hostEndpoint as string | null }
          : {}),
      });
      input.sendResponse(requestId, { space });
      return true;
    }
    if (method === 'transport.endpoints.list') {
      input.sendResponse(requestId, {
        endpoints: service.listTransportEndpoints(ctx, {
          ...(typeof params.spaceId === 'string' ? { spaceId: params.spaceId } : {}),
          ...(typeof params.customEndpoint === 'string' || params.customEndpoint === null
            ? { customEndpoint: params.customEndpoint as string | null }
            : {}),
        }),
      });
      return true;
    }
    if (method === 'space.members.list') {
      input.sendResponse(requestId, {
        members: service.listSpaceMembers(ctx, typeof params.spaceId === 'string' ? params.spaceId : undefined),
      });
      return true;
    }
    if (method === 'invite.list') {
      input.sendResponse(requestId, {
        invites: service.listSpaceInvites(ctx, typeof params.spaceId === 'string' ? params.spaceId : undefined),
      });
      return true;
    }
    if (method === 'invite.create') {
      const invite = service.createSpaceInvite(ctx, {
        ...(typeof params.spaceId === 'string' ? { spaceId: params.spaceId } : {}),
        kind: params.kind === 'zavorth_peer' ? 'zavorth_peer' : 'person',
        ...(typeof params.role === 'string' ? { role: params.role as ConversationMemberRole } : {}),
        ...(typeof params.label === 'string' || params.label === null ? { label: params.label as string | null } : {}),
        ...(typeof params.hostEndpoint === 'string' || params.hostEndpoint === null
          ? { hostEndpoint: params.hostEndpoint as string | null }
          : {}),
        ...(typeof params.maxUses === 'number' || params.maxUses === null ? { maxUses: params.maxUses as number | null } : {}),
        ...(typeof params.expiresInHours === 'number' || params.expiresInHours === null
          ? { expiresInHours: params.expiresInHours as number | null }
          : {}),
      });
      input.sendResponse(requestId, { invite });
      return true;
    }
    if (method === 'invite.revoke') {
      const ok = service.revokeSpaceInvite(ctx, String(params.code ?? ''));
      input.sendResponse(requestId, { ok });
      return true;
    }
    if (method === 'invite.accept') {
      const result = service.acceptSpaceInvite(
        baseCtx,
        String(params.code ?? ''),
        typeof params.peerLabel === 'string' ? params.peerLabel : undefined,
      );
      input.sendResponse(requestId, result);
      return true;
    }
    if (method === 'conversation.create') {
      const visibility = requireChannelVisibility(params.visibility ?? 'public');
      const members = parseConversationMembers(params.members);
      const channel = service.createChannel(ctx, {
        ...(typeof params.id === 'string' && params.id.trim() ? { id: params.id.trim() as ConversationId } : {}),
        name: String(params.name ?? ''),
        visibility,
        ...(typeof params.topic === 'string' ? { topic: params.topic } : {}),
        ...(Array.isArray(params.audienceRoleIds)
          ? { audienceRoleIds: params.audienceRoleIds.map((r) => String(r)) }
          : {}),
        ...(typeof params.categoryId === 'string' || params.categoryId === null
          ? { categoryId: params.categoryId as string | null }
          : {}),
        ...(typeof params.icon === 'string' || params.icon === null
          ? { icon: params.icon as string | null }
          : {}),
        ...(typeof params.color === 'string' || params.color === null
          ? { color: params.color as string | null }
          : {}),
        ...(typeof params.defaultView === 'string'
          ? { defaultView: params.defaultView as 'stream' | 'gallery' | 'topics' }
          : {}),
        ...(typeof params.position === 'number' ? { position: params.position } : {}),
        ...(typeof params.syncPermissions === 'boolean' ? { syncPermissions: params.syncPermissions } : {}),
        ...(typeof params.slowmodeSeconds === 'number' ? { slowmodeSeconds: params.slowmodeSeconds } : {}),
        ...(members ? { members } : {}),
      });
      input.sendResponse(requestId, { conversation: channel });
      return true;
    }
    if (method === 'conversation.update') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      if (!id) {
        input.sendError(requestId, 'invalid_params', 'conversationId is required');
        return true;
      }
      const conversation = resolveConversationService(deps).updateChannel(ctx, id, {
        ...(typeof params.name === 'string' ? { name: params.name } : {}),
        ...(typeof params.topic === 'string' ? { topic: params.topic } : {}),
        ...(typeof params.visibility === 'string'
          ? { visibility: params.visibility as 'public' | 'private' | 'role_restricted' | 'user_only' }
          : {}),
        ...(typeof params.categoryId === 'string' || params.categoryId === null
          ? { categoryId: params.categoryId as string | null }
          : {}),
        ...(typeof params.icon === 'string' || params.icon === null
          ? { icon: params.icon as string | null }
          : {}),
        ...(typeof params.color === 'string' || params.color === null
          ? { color: params.color as string | null }
          : {}),
        ...(typeof params.defaultView === 'string'
          ? { defaultView: params.defaultView as 'stream' | 'gallery' | 'topics' }
          : {}),
        ...(typeof params.position === 'number' ? { position: params.position } : {}),
        ...(typeof params.syncPermissions === 'boolean' ? { syncPermissions: params.syncPermissions } : {}),
        ...(typeof params.slowmodeSeconds === 'number' ? { slowmodeSeconds: params.slowmodeSeconds } : {}),
        ...(typeof params.archivedAt === 'number' || params.archivedAt === null
          ? { archivedAt: params.archivedAt as number | null }
          : {}),
      });
      resolveRealtimeService(deps).publishEvent({
        orgId: ctx.orgId,
        conversationId: conversation.id,
        type: 'conversation.updated',
        payload: { conversation },
      });
      input.sendResponse(requestId, { conversation });
      return true;
    }

    if (method === 'conversation.dm') {
      const rawParticipants = Array.isArray(params.participants) ? params.participants : [];
      const participants = rawParticipants.map((p) => {
        const rec = p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
        return {
          type: requireConversationMemberType(rec.type),
          id: String(rec.id ?? ''),
        };
      });
      const channel = service.createOrGetDm(ctx, {
        participants,
        ...(typeof params.name === 'string' ? { name: params.name } : {}),
      });
      input.sendResponse(requestId, { conversation: channel });
      return true;
    }
    if (method === 'conversation.join') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, { member: service.joinConversation(ctx, id) });
      return true;
    }
    if (method === 'conversation.leave') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      service.leaveConversation(ctx, id);
      input.sendResponse(requestId, { ok: true, conversationId: id });
      return true;
    }
    if (method === 'conversation.members.add') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const member = service.addMember(ctx, id, parseConversationMember(params));
      input.sendResponse(requestId, { member });
      return true;
    }
    if (method === 'conversation.members.remove') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      service.removeMember(
        ctx,
        id,
        requireConversationMemberType(params.memberType),
        String(params.memberId ?? ''),
      );
      input.sendResponse(requestId, { ok: true, conversationId: id });
      return true;
    }
    if (method === 'conversation.members.update') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const memberType = requireConversationMemberType(params.memberType);
      if (memberType !== 'agent') {
        throw new GatewayConversationError(
          'invalid_params',
          'Only agent members support autoReply updates.',
        );
      }
      const member = service.updateAgentAutoReply(
        ctx,
        id,
        String(params.memberId ?? ''),
        requireBoolean(params.autoReply, 'autoReply'),
      );
      input.sendResponse(requestId, { member });
      return true;
    }
    if (method === 'conversation.send') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const clientId = String(params.clientId ?? '').trim() as ClientId;
      const body = String(params.body ?? params.message ?? '').trim();
      const threadId = parseOptionalMessageId(params.threadId, 'threadId');
      const claimedOrgId = typeof params.orgId === 'string' && params.orgId.trim()
        ? (params.orgId.trim() as OrgId)
        : undefined;
      const opsHandler = input.deps.opsControl ?? resolveDefaultOpsControlHandler(input.sendEvent);
      let dispatchParams: Record<string, unknown>;
      try {
        dispatchParams = enrichDispatchParamsWithUploads(params, opsHandler);
      } catch (error: unknown) {
        throw new GatewayConversationError(
          'invalid_params',
          error instanceof Error ? error.message : 'Invalid attachment upload receipt.',
        );
      }
      const receipt = await service.sendMessage(
        ctx,
        {
          conversationId: id,
          clientId,
          body,
          ...(threadId ? { threadId } : {}),
          ...(claimedOrgId ? { claimedOrgId } : {}),
        },
        async () => deps.processChatSend({
          ...dispatchParams,
          sessionId: String(params.sessionId ?? id),
          message: body,
          text: body,
          platform: String(params.platform ?? 'web'),
        }),
      );
      publishConversationSendReceipt(deps, ctx, {
        conversationId: id,
        threadId: threadId ?? null,
        receipt,
      });
      input.sendResponse(requestId, receipt);
      return true;
    }
    if (method === 'conversation.reconcile') {
      const clientId = String(params.clientId ?? '').trim() as ClientId;
      input.sendResponse(requestId, service.reconcileSubmission(ctx, clientId));
      return true;
    }
    if (method === 'conversation.audit.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, { events: service.listAuditEvents(ctx, id) });
      return true;
    }
    if (method === 'message.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, {
        messages: resolveThreadService(deps).listConversationMessages(ctx, id),
      });
      return true;
    }
    if (method === 'thread.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const rootMessageId = String(params.rootMessageId ?? '').trim() as MessageId;
      input.sendResponse(requestId, {
        messages: resolveThreadService(deps).listThreadMessages(ctx, id, rootMessageId),
      });
      return true;
    }
    if (method === 'message.update') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      const body = typeof params.body === 'string' ? params.body : '';
      if (!id || !messageId || !body.trim()) {
        input.sendError(requestId, 'invalid_params', 'conversationId, messageId, and body are required');
        return true;
      }
      const message = resolveThreadService(deps).updateMessage(ctx, id, messageId, body);
      input.sendResponse(requestId, { message });
      return true;
    }
    if (method === 'message.delete') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      if (!id || !messageId) {
        input.sendError(requestId, 'invalid_params', 'conversationId and messageId are required');
        return true;
      }
      const res = resolveThreadService(deps).deleteMessage(ctx, id, messageId);
      input.sendResponse(requestId, res);
      return true;
    }
    if (method === 'thread.reply') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const rootMessageId = String(params.rootMessageId ?? '').trim() as MessageId;
      const messageId = (String(params.messageId ?? '').trim() || `msg-${Date.now()}`) as MessageId;
      const body = String(params.body ?? '').trim();
      const message = resolveThreadService(deps).registerMessage(ctx, {
        id: messageId,
        conversationId: id,
        rootMessageId,
        body,
      });
      input.sendResponse(requestId, { message });
      return true;
    }
    if (method === 'pin.add') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      input.sendResponse(requestId, { pin: resolveThreadService(deps).pinMessage(ctx, id, messageId) });
      return true;
    }
    if (method === 'pin.remove') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      input.sendResponse(requestId, { removed: resolveThreadService(deps).unpinMessage(ctx, id, messageId) });
      return true;
    }
    if (method === 'pin.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      input.sendResponse(requestId, { pins: resolveThreadService(deps).listPins(ctx, id) });
      return true;
    }
    if (method === 'reaction.toggle') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const messageId = String(params.messageId ?? '').trim() as MessageId;
      const emoji = typeof params.emoji === 'string' ? params.emoji.trim() : '';
      if (!id || !messageId || !emoji) {
        input.sendError(requestId, 'invalid_params', 'conversationId, messageId, and emoji are required');
        return true;
      }
      const res = resolveThreadService(deps).toggleReaction(ctx, id, messageId, emoji);
      input.sendResponse(requestId, res);
      return true;
    }
    if (method === 'reaction.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      if (!id) {
        input.sendError(requestId, 'invalid_params', 'conversationId is required');
        return true;
      }
      input.sendResponse(requestId, { reactions: resolveThreadService(deps).listReactions(ctx, id) });
      return true;
    }
    if (method === 'follow.set') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const threadId = typeof params.threadId === 'string' && params.threadId.trim()
        ? (params.threadId.trim() as MessageId)
        : null;
      const follow = params.follow !== false;
      const svc = resolveThreadService(deps);
      if (follow) {
        input.sendResponse(requestId, { follow: svc.follow(ctx, id, threadId) });
      } else {
        input.sendResponse(requestId, { unfollowed: svc.unfollow(ctx, id, threadId) });
      }
      return true;
    }
    if (method === 'follow.list') {
      input.sendResponse(requestId, { threads: resolveThreadService(deps).listFollowedThreads(ctx) });
      return true;
    }
    if (method === 'mention.list') {
      const unreadOnly = params.unreadOnly === true;
      input.sendResponse(requestId, {
        notifications: resolveThreadService(deps).listMentionNotifications(ctx, unreadOnly),
      });
      return true;
    }
    if (method === 'mention.read') {
      const notificationId = typeof params.notificationId === 'string' ? params.notificationId.trim() : '';
      if (!notificationId) {
        input.sendError(requestId, 'invalid_params', 'notificationId is required');
        return true;
      }
      resolveThreadService(deps).markMentionRead(ctx, notificationId);
      input.sendResponse(requestId, { ok: true, notificationId });
      return true;
    }
    if (method === 'conversation.approval.list') {
      const id = String(params.conversationId ?? '').trim() as ConversationId;
      const surface = typeof params.surface === 'string' ? params.surface.trim() : '';
      const approvalService = resolveApprovalService(deps);
      input.sendResponse(
        requestId,
        surface
          ? approvalService.listApprovalsForSurface(ctx, id, surface)
          : { approvals: approvalService.listApprovals(ctx, id) },
      );
      return true;
    }
    if (method === 'conversation.approval.decide') {
      const approvalId = typeof params.approvalId === 'string' ? params.approvalId.trim() : '';
      if (!approvalId) {
        input.sendError(requestId, 'invalid_params', 'approvalId is required');
        return true;
      }
      if (params.decision !== 'approve' && params.decision !== 'reject') {
        input.sendError(requestId, 'invalid_params', 'decision must be "approve" or "reject"');
        return true;
      }
      const decision = params.decision;
      const idempotencyKey = typeof params.idempotencyKey === 'string' && params.idempotencyKey.trim()
        ? params.idempotencyKey.trim()
        : undefined;
      const decided = await resolveApprovalService(deps).decideApproval(ctx, {
        approvalId,
        decision,
        ...(idempotencyKey ? { idempotencyKey } : {}),
        ...(params.retryUnknown === true ? { retryUnknown: true } : {}),
      });
      input.sendResponse(requestId, { approval: decided });
      return true;
    }
    if (method === 'conversation.approval.reconcile') {
      const approvalId = typeof params.approvalId === 'string' ? params.approvalId.trim() : '';
      if (!approvalId) {
        input.sendError(requestId, 'invalid_params', 'approvalId is required');
        return true;
      }
      if (params.outcome !== 'succeeded' && params.outcome !== 'failed') {
        input.sendError(requestId, 'invalid_params', 'outcome must be "succeeded" or "failed"');
        return true;
      }
      const outcome = params.outcome;
      const error = typeof params.error === 'string' ? params.error : undefined;
      const reconciled = resolveApprovalService(deps).reconcileExecution(ctx, {
        approvalId,
        outcome,
        ...(error ? { error } : {}),
      });
      input.sendResponse(requestId, { approval: reconciled });
      return true;
    }
    if (method === 'conversation.approval.audit.list') {
      const approvalId = typeof params.approvalId === 'string' ? params.approvalId.trim() : '';
      if (!approvalId) {
        input.sendError(requestId, 'invalid_params', 'approvalId is required');
        return true;
      }
      input.sendResponse(requestId, {
        audit: resolveApprovalService(deps).listAudit(ctx, approvalId),
      });
      return true;
    }
    if (method === 'decision.list') {
      const decisions = resolveApprovalService(deps).decisions;
      const conversationId =
        typeof params.conversationId === 'string' && params.conversationId.trim()
          ? (params.conversationId.trim() as ConversationId)
          : undefined;
      const groupKey =
        typeof params.groupKey === 'string' && params.groupKey.trim()
          ? params.groupKey.trim()
          : undefined;
      input.sendResponse(requestId, {
        decisions: decisions.listRequests(
          { orgId: ctx.orgId, userId: ctx.userId, orgRole: ctx.orgRole, roles: ctx.roles },
          {
            ...(conversationId ? { conversationId } : {}),
            ...(groupKey ? { groupKey } : {}),
          },
        ),
      });
      return true;
    }
    if (method === 'decision.get') {
      const decisionId = String(params.decisionId ?? '').trim();
      const decision = resolveApprovalService(deps).decisions.getRequest(
        { orgId: ctx.orgId, userId: ctx.userId, orgRole: ctx.orgRole, roles: ctx.roles },
        decisionId,
      );
      input.sendResponse(requestId, { decision });
      return true;
    }
    if (method === 'decision.answer') {
      const decisionId = String(params.decisionId ?? '').trim();
      const revision = Number(params.revision ?? 1);
      const deny = params.deny === true;
      const decisionCtx = {
        orgId: ctx.orgId,
        userId: ctx.userId,
        orgRole: ctx.orgRole,
        roles: ctx.roles,
      };
      const decisions = resolveApprovalService(deps).decisions;
      const existing = decisions.getRequest(decisionCtx, decisionId);
      if (existing.execution?.required) {
        input.sendError(
          requestId,
          'invalid_params',
          "Execution-backed decisions must be decided via 'conversation.approval.decide'.",
        );
        return true;
      }
      const rawAnswers = Array.isArray(params.answers) ? params.answers : [];
      const answers = rawAnswers.map((item) => {
        const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          questionId: String(rec.questionId ?? '').trim(),
          selectedOptionIds: Array.isArray(rec.selectedOptionIds)
            ? rec.selectedOptionIds.map((id) => String(id))
            : [],
          ...(typeof rec.writeInText === 'string' ? { writeInText: rec.writeInText } : {}),
        };
      });
      const answered = await decisions.answer(
        decisionCtx,
        { decisionId, revision, answers, ...(deny ? { deny: true } : {}) },
      );
      input.sendResponse(requestId, { decision: answered });
      return true;
    }
    if (method === 'decision.reconcile') {
      const decisionId = String(params.decisionId ?? '').trim();
      const outcome = params.outcome === 'completed' ? 'completed' : 'failed';
      const evidence = String(params.evidence ?? '').trim() || `Reconciled as ${outcome}.`;
      const reconciled = resolveApprovalService(deps).decisions.reconcile(
        { orgId: ctx.orgId, userId: ctx.userId, orgRole: ctx.orgRole, roles: ctx.roles },
        { decisionId, outcome, evidence },
      );
      input.sendResponse(requestId, { decision: reconciled });
      return true;
    }
    if (method === 'decision.cancel') {
      const decisionId = String(params.decisionId ?? '').trim();
      const reason = String(params.reason ?? '').trim() || 'Cancelled via control socket.';
      const cancelled = resolveApprovalService(deps).decisions.cancel(
        { orgId: ctx.orgId, userId: ctx.userId, orgRole: ctx.orgRole, roles: ctx.roles },
        decisionId,
        reason,
      );
      input.sendResponse(requestId, { decision: cancelled });
      return true;
    }
    return false;
  } catch (error: unknown) {
    if (error instanceof GatewayConversationError) {
      input.sendError(requestId, error.code, error.message);
      return true;
    }
    if (error instanceof Error && error.name === 'DecisionError' && 'code' in error) {
      input.sendError(requestId, String((error as { code: unknown }).code), error.message);
      return true;
    }
    throw error;
  }
}

const READ_ONLY_GATEWAY_METHODS = new Set<string>([
  'hello',
  'ping',
  'subscribe',
  'session.state',
  'session.list',
  'session.branches.list',
  'sessions.branches.list',
  'chat.history',
  'canvas.document.read',
  'board.get',
  'device.pair.list',
  'device.pair.request',
  'update.status',
  'update.check',
  'meeting.status',
  'meeting.transcript',
  'meeting.transcript.get',
  'meeting.sessions.list',
  'approvals.list',
  'artifacts.list',
  'artifacts.diff',
  'memory.recall',
  'memory.sources',
  'mode.get',
  'mode.escalation.list',
  'capabilities.list',
  'cron.list',
  'sessions.groups.list',
  'desktop.resources',
  'room.status',
  'codex.list',
  'codex.get',
  'codex.search',
  'codex.query',
  'codex.status',
  'conversation.get',
  'conversation.list',
  'message.list',
  'thread.list',
  'pin.list',
  'follow.list',
  'mention.list',
  'conversation.approval.list',
  'conversation.approval.audit.list',
  'decision.list',
  'decision.get',
  'ops.status',
  'mail.status',
  'voice.status',
  'mcp.list',
  'oauth.list',
]);

const PAIRING_ADMIN_GATEWAY_METHODS = new Set<string>([
  'device.pair.approve',
  'device.pair.reject',
  'device.pair.remove',
  'device.pair.rename',
  'device.token.revoke',
]);

const APPROVAL_RESOLVE_GATEWAY_METHODS = new Set<string>([
  'approval.resolve',
  'approvals.resolve',
  'conversation.approval.decide',
  'conversation.approval.reconcile',
  'decision.answer',
  'decision.reconcile',
  'decision.cancel',
]);

const ADMIN_ONLY_GATEWAY_METHODS = new Set<string>([
  'update.run',
  'selfmod.preview',
  'selfmod.apply',
  'selfmod.rollback',
  'capabilities.enable',
  'capabilities.disable',
]);

function hasOperatorScope(scopes: readonly string[], required: string): boolean {
  if (scopes.includes('operator.admin')) {
    return true;
  }
  if (required === 'operator.read') {
    return scopes.includes('operator.read') || scopes.includes('operator.write');
  }
  return scopes.includes(required);
}

function checkDeviceCallerScope(
  method: string,
  params: Record<string, unknown>,
  caller: GatewayCallerAuthContext,
): string | null {
  if (method === 'hello' || method === 'ping' || method === 'subscribe') {
    return null;
  }
  if (method === 'device.token.rotate') {
    const targetDeviceId = String(params.deviceId || '').trim();
    if (hasOperatorScope(caller.scopes, 'operator.pairing')) {
      return null;
    }
    if (caller.deviceId && targetDeviceId === caller.deviceId && hasOperatorScope(caller.scopes, 'operator.read')) {
      return null;
    }
    return `Caller device lacks required scope "operator.pairing" for method "${method}".`;
  }
  if (ADMIN_ONLY_GATEWAY_METHODS.has(method)) {
    return hasOperatorScope(caller.scopes, 'operator.admin')
      ? null
      : `Caller device lacks required scope "operator.admin" for method "${method}".`;
  }
  if (PAIRING_ADMIN_GATEWAY_METHODS.has(method)) {
    return hasOperatorScope(caller.scopes, 'operator.pairing')
      ? null
      : `Caller device lacks required scope "operator.pairing" for method "${method}".`;
  }
  if (APPROVAL_RESOLVE_GATEWAY_METHODS.has(method)) {
    return hasOperatorScope(caller.scopes, 'operator.approvals')
      ? null
      : `Caller device lacks required scope "operator.approvals" for method "${method}".`;
  }
  if (READ_ONLY_GATEWAY_METHODS.has(method)) {
    return hasOperatorScope(caller.scopes, 'operator.read')
      ? null
      : `Caller device lacks required scope "operator.read" for method "${method}".`;
  }
  return hasOperatorScope(caller.scopes, 'operator.write')
    ? null
    : `Caller device lacks required scope "operator.write" for method "${method}".`;
}
